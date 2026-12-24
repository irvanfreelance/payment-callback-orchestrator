import { computeBackoffMs } from "@/lib/domain/status";
import { withTransaction } from "@/lib/db/client";
import {
  claimDueJobs,
  markJobDelivered,
  markJobRetryOrDead,
  reapStaleJobs,
  type DeliveryJobRow,
} from "@/lib/db/queries/delivery-jobs";
import { insertDeliveryAttempt } from "@/lib/db/queries/delivery-attempts";
import { getPlatformById } from "@/lib/db/queries/platforms";
import { signOutboundPayload } from "@/lib/security/signature";
import { tryResolveSecret } from "@/lib/security/secrets";

const breaker = new Map<string, { failures: number; openUntil: number }>();

function circuitOpen(platformId: string): boolean {
  const state = breaker.get(platformId);
  return Boolean(state && state.openUntil > Date.now());
}

function recordFailure(platformId: string) {
  const state = breaker.get(platformId) ?? { failures: 0, openUntil: 0 };
  state.failures += 1;
  if (state.failures >= 5) {
    state.openUntil = Date.now() + 2 * 60_000;
    state.failures = 0;
  }
  breaker.set(platformId, state);
}

function recordSuccess(platformId: string) {
  breaker.delete(platformId);
}

async function deliverOne(job: DeliveryJobRow, trigger: "worker" | "manual_replay"): Promise<void> {
  const platform = await getPlatformById(job.platform_id);
  if (!platform) {
    await markJobRetryOrDead({
      id: job.id,
      attemptCount: job.attempt_count + 1,
      maxAttempts: job.max_attempts,
      httpStatus: null,
      error: "platform_missing",
      nextRetryAt: new Date(Date.now() + computeBackoffMs(job.attempt_count + 1)).toISOString(),
    });
    return;
  }

  if (circuitOpen(platform.id)) {
    await markJobRetryOrDead({
      id: job.id,
      attemptCount: job.attempt_count,
      maxAttempts: job.max_attempts,
      httpStatus: null,
      error: "circuit_open",
      nextRetryAt: new Date(Date.now() + 60_000).toISOString(),
    });
    return;
  }

  const secret = tryResolveSecret(platform.webhook_secret_ref);
  const previous = tryResolveSecret(platform.previous_webhook_secret_ref);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify(job.payload);
  const signatures = [
    secret ? signOutboundPayload(secret, timestamp, rawBody) : null,
    previous ? signOutboundPayload(previous, timestamp, rawBody) : null,
  ].filter(Boolean);
  const attemptNo = job.attempt_count + 1;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Orchestrator-Event-Id": job.event_id,
    "X-Orchestrator-Timestamp": timestamp,
    "X-Orchestrator-Signature": signatures.join(",") || "v1=missing",
    "X-Orchestrator-Delivery-Attempt": String(attemptNo),
    "User-Agent": "PaymentOrchestrator/1.0",
  };

  const started = Date.now();
  let responseStatus: number | null = null;
  let responseBody: string | null = null;
  let errorClass: string | null = null;
  let errorMessage: string | null = null;
  let succeeded = false;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), platform.delivery_timeout_ms);
    const response = await fetch(job.target_url, {
      method: "POST",
      headers,
      body: rawBody,
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timeout);
    responseStatus = response.status;
    responseBody = (await response.text()).slice(0, 4000);
    succeeded = response.status >= 200 && response.status < 300;
    if (!succeeded) {
      errorClass = response.status >= 500 ? "http_5xx" : "http_error";
      errorMessage = `Platform returned ${response.status}`;
    }
  } catch (err) {
    errorClass = err instanceof Error && err.name === "AbortError" ? "timeout" : "network";
    errorMessage = err instanceof Error ? err.message : "delivery_failed";
  }

  await insertDeliveryAttempt({
    delivery_job_id: job.id,
    attempt_no: attemptNo,
    trigger_source: trigger,
    request_url: job.target_url,
    request_headers: headers,
    response_status: responseStatus,
    response_body: responseBody,
    duration_ms: Date.now() - started,
    succeeded,
    error_class: errorClass,
    error_message: errorMessage,
  });

  if (succeeded) {
    recordSuccess(platform.id);
    await markJobDelivered(job.id, responseStatus ?? 200, trigger === "manual_replay" ? "manual_replay" : "webhook");
    return;
  }

  recordFailure(platform.id);
  await markJobRetryOrDead({
    id: job.id,
    attemptCount: attemptNo,
    maxAttempts: job.max_attempts,
    httpStatus: responseStatus,
    error: errorMessage ?? "delivery_failed",
    nextRetryAt: new Date(Date.now() + computeBackoffMs(attemptNo)).toISOString(),
  });
}

export async function runDeliveryWorker(workerId: string, batchSize = 20): Promise<{
  claimed: number;
  reaped: number;
}> {
  const reaped = await reapStaleJobs();
  const jobs = await withTransaction((client) => claimDueJobs(client, batchSize, workerId));
  for (const job of jobs) {
    await deliverOne(job, "worker");
  }
  return { claimed: jobs.length, reaped };
}

export async function pingPlatform(platformId: string): Promise<{
  http_status: number | null;
  duration_ms: number;
  succeeded: boolean;
  error: string | null;
}> {
  const platform = await getPlatformById(platformId);
  if (!platform) {
    return { http_status: null, duration_ms: 0, succeeded: false, error: "platform_not_found" };
  }
  const secret = tryResolveSecret(platform.webhook_secret_ref);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = {
    event_id: `ping-${Date.now()}`,
    event_type: "ping",
    sent_at: new Date().toISOString(),
    platform: { code: platform.code, domain: platform.domain },
  };
  const rawBody = JSON.stringify(payload);
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), platform.delivery_timeout_ms);
    const response = await fetch(platform.webhook_url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Orchestrator-Event-Id": payload.event_id,
        "X-Orchestrator-Timestamp": timestamp,
        "X-Orchestrator-Signature": secret ? signOutboundPayload(secret, timestamp, rawBody) : "v1=missing",
        "User-Agent": "PaymentOrchestrator/1.0",
      },
      body: rawBody,
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return {
      http_status: response.status,
      duration_ms: Date.now() - started,
      succeeded: response.status >= 200 && response.status < 300,
      error: null,
    };
  } catch (err) {
    return {
      http_status: null,
      duration_ms: Date.now() - started,
      succeeded: false,
      error: err instanceof Error ? err.message : "ping_failed",
    };
  }
}
