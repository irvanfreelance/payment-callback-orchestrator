import { withTransaction } from "@/lib/db/client";
import {
  claimDueJobs,
  getDeliveryJobById,
  markJobDelivered,
  markJobFallback,
  markJobRetryOrDead,
  reapStuckJobs,
  requeueJob,
} from "@/lib/db/queries/delivery-jobs";
import { insertDeliveryAttempt } from "@/lib/db/queries/delivery-attempts";
import { getPlatformById } from "@/lib/db/queries/platforms";
import { insertAuditLog } from "@/lib/db/queries/replay-audit-logs";
import { computeBackoffMs, signOutboundPayload } from "@/lib/security/hmac";
import { resolveSecret } from "@/lib/security/secrets";

const circuit = new Map<string, { failures: number; openUntil: number }>();

function circuitOpen(platformId: string): boolean {
  const state = circuit.get(platformId);
  return Boolean(state && state.openUntil > Date.now());
}

function recordCircuit(platformId: string, success: boolean) {
  const current = circuit.get(platformId) ?? { failures: 0, openUntil: 0 };
  if (success) {
    circuit.set(platformId, { failures: 0, openUntil: 0 });
    return;
  }
  const failures = current.failures + 1;
  circuit.set(platformId, {
    failures,
    openUntil: failures >= 5 ? Date.now() + 60_000 : 0,
  });
}

export async function deliverClaimedJobs(workerId: string, batchSize = 20): Promise<{ claimed: number; delivered: number; retried: number; dead: number }> {
  await reapStuckJobs();
  const jobs = await withTransaction((client) => claimDueJobs(client, batchSize, workerId));
  let delivered = 0;
  let retried = 0;
  let dead = 0;

  for (const job of jobs) {
    if (circuitOpen(job.platform_id)) {
      await withTransaction(async (client) => {
        await markJobRetryOrDead(client, job.id, {
          attemptCount: job.attempt_count,
          maxAttempts: job.max_attempts,
          httpStatus: null,
          error: "circuit_open",
          nextRetryAt: new Date(Date.now() + 60_000),
        });
      });
      retried += 1;
      continue;
    }

    const platform = await getPlatformById(job.platform_id);
    const timeout = platform?.delivery_timeout_ms ?? 10_000;
    const rawBody = JSON.stringify({
      ...job.payload,
      event_id: job.event_id,
      sent_at: new Date().toISOString(),
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    let signature = "v1=unsigned";
    try {
      if (platform) {
        const secret = resolveSecret(platform.webhook_secret_ref);
        signature = signOutboundPayload(secret, timestamp, rawBody);
        if (platform.previous_webhook_secret_ref) {
          try {
            const previous = resolveSecret(platform.previous_webhook_secret_ref);
            signature = `${signature},${signOutboundPayload(previous, timestamp, rawBody)}`;
          } catch {
            // Secret lama opsional selama rotasi.
          }
        }
      }
    } catch {
      signature = "v1=missing_secret";
    }

    const headers = {
      "Content-Type": "application/json",
      "X-Orchestrator-Event-Id": job.event_id,
      "X-Orchestrator-Timestamp": timestamp,
      "X-Orchestrator-Signature": signature,
      "X-Orchestrator-Delivery-Attempt": String(job.attempt_count + 1),
      "User-Agent": "PaymentOrchestrator/1.0",
    };

    const started = Date.now();
    let responseStatus: number | null = null;
    let responseBody: string | null = null;
    let succeeded = false;
    let errorClass: string | null = null;
    let errorMessage: string | null = null;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      const response = await fetch(job.target_url, {
        method: "POST",
        headers,
        body: rawBody,
        redirect: "manual",
        signal: controller.signal,
      });
      clearTimeout(timer);
      responseStatus = response.status;
      responseBody = (await response.text()).slice(0, 4000);
      succeeded = response.status >= 200 && response.status < 300;
      if (!succeeded) {
        errorClass = response.status >= 500 ? "http_5xx" : "http_4xx";
        errorMessage = `Platform returned ${response.status}`;
      }
    } catch (error) {
      errorClass = "network";
      errorMessage = error instanceof Error ? error.message : "delivery_failed";
    }

    const duration = Date.now() - started;
    const attemptNo = job.attempt_count + 1;
    recordCircuit(job.platform_id, succeeded);

    await withTransaction(async (client) => {
      await insertDeliveryAttempt(client, {
        delivery_job_id: job.id,
        attempt_no: attemptNo,
        trigger_source: "worker",
        request_url: job.target_url,
        request_headers: headers,
        response_status: responseStatus,
        response_body: responseBody,
        duration_ms: duration,
        succeeded,
        error_class: errorClass,
        error_message: errorMessage,
      });
      if (succeeded) {
        await markJobDelivered(client, job.id, responseStatus ?? 200, "webhook");
      } else {
        await markJobRetryOrDead(client, job.id, {
          attemptCount: attemptNo,
          maxAttempts: job.max_attempts,
          httpStatus: responseStatus,
          error: errorMessage ?? "delivery_failed",
          nextRetryAt: new Date(Date.now() + computeBackoffMs(attemptNo)),
        });
      }
    });

    if (succeeded) delivered += 1;
    else if (attemptNo >= job.max_attempts) dead += 1;
    else retried += 1;
  }

  return { claimed: jobs.length, delivered, retried, dead };
}

export async function retryDeliveryJob(input: {
  jobId: string;
  reason: string;
  actorId: string;
  batchId?: string | null;
  action?: "manual_replay" | "batch_replay";
}): Promise<{ updated: boolean; audit_log_id?: string }> {
  const job = await getDeliveryJobById(input.jobId);
  if (!job) return { updated: false };
  return withTransaction(async (client) => {
    const updated = await requeueJob(client, input.jobId);
    if (!updated) return { updated: false };
    const audit = await insertAuditLog(client, {
      batch_id: input.batchId ?? null,
      action: input.action ?? "manual_replay",
      actor_type: "admin",
      actor_id: input.actorId,
      reason: input.reason,
      delivery_job_id: job.id,
      inbound_callback_id: job.inbound_callback_id,
      payment_transaction_id: job.payment_transaction_id,
      platform_id: job.platform_id,
      previous_state: { status: job.status, attempt_count: job.attempt_count },
      new_state: { status: "pending" },
    });
    return { updated: true, audit_log_id: audit.id };
  });
}

export async function fallbackDeliveryJob(input: {
  jobId: string;
  reason: string;
  actorId: string;
}): Promise<{ updated: boolean; audit_log_id?: string }> {
  const job = await getDeliveryJobById(input.jobId);
  if (!job) return { updated: false };
  return withTransaction(async (client) => {
    const updated = await markJobFallback(client, input.jobId);
    if (!updated) return { updated: false };
    const audit = await insertAuditLog(client, {
      action: "fallback_mark_paid",
      actor_type: "admin",
      actor_id: input.actorId,
      reason: input.reason,
      delivery_job_id: job.id,
      inbound_callback_id: job.inbound_callback_id,
      payment_transaction_id: job.payment_transaction_id,
      platform_id: job.platform_id,
      previous_state: { status: job.status },
      new_state: { status: "delivered", completion_method: "manual_fallback" },
    });
    return { updated: true, audit_log_id: audit.id };
  });
}
