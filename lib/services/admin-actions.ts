import { randomUUID } from "node:crypto";
import { getDeliveryJobById, markJobFallback, requeueDeliveryJob, listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { insertAuditLog } from "@/lib/db/queries/replay-audit-logs";
import { getInboundCallbackById, updateInboundCallbackProcessing } from "@/lib/db/queries/inbound-callbacks";
import { assignTransactionPlatform, getPaymentTransactionById } from "@/lib/db/queries/payment-transactions";
import { getPlatformByCode } from "@/lib/db/queries/platforms";
import { insertRoutingRule } from "@/lib/db/queries/routing-rules";
import { insertDeliveryJob } from "@/lib/db/queries/delivery-jobs";
import { eventTypeForStatus, type NormalizedStatus } from "@/lib/domain/status";
import { cacheInvalidate } from "@/lib/cache";

export async function retryDeliveryJob(input: {
  jobId: string;
  reason: string;
  actorId: string;
  resetAttempts?: boolean;
  ip?: string | null;
  batchId?: string | null;
  action?: "manual_replay" | "batch_replay";
}) {
  const job = await getDeliveryJobById(input.jobId);
  if (!job) return { updated: false as const, error: "not_found" };
  const updated = await requeueDeliveryJob(job.id, Boolean(input.resetAttempts));
  if (!updated) return { updated: false as const, error: "not_retryable" };
  const audit = await insertAuditLog({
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
    new_state: { status: "pending", reset_attempts: Boolean(input.resetAttempts) },
    ip_address: input.ip ?? null,
  });
  return { updated: true as const, delivery_job_id: job.id, status: "pending", audit_log_id: audit.id };
}

export async function bulkRetryDeliveryJobs(input: {
  ids?: string[];
  reason: string;
  actorId: string;
  platform?: string | null;
  status?: string | null;
  ip?: string | null;
}) {
  const batchId = randomUUID();
  let jobs = [];
  if (input.ids?.length) {
    for (const id of input.ids) {
      const job = await getDeliveryJobById(id);
      if (job) jobs.push(job);
    }
  } else {
    jobs = await listDeliveryJobs({
      status: input.status ?? null,
      statuses: input.status ? null : ["retrying", "dead"],
      platform: input.platform ?? null,
      q: null,
      from: null,
      to: null,
      retryCenter: !input.status,
      limit: 100,
      cursor: null,
    });
  }
  const results = [];
  for (const job of jobs) {
    results.push(
      await retryDeliveryJob({
        jobId: job.id,
        reason: input.reason,
        actorId: input.actorId,
        ip: input.ip,
        batchId,
        action: "batch_replay",
      }),
    );
  }
  return { batch_id: batchId, count: results.filter((r) => r.updated).length, results };
}

export async function fallbackDeliveryJob(input: {
  jobId: string;
  reason: string;
  actorId: string;
  ip?: string | null;
}) {
  const job = await getDeliveryJobById(input.jobId);
  if (!job) return { updated: false as const, error: "not_found" };
  const updated = await markJobFallback(job.id);
  if (!updated) return { updated: false as const, error: "not_fallbackable" };
  const audit = await insertAuditLog({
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
    ip_address: input.ip ?? null,
  });
  return { updated: true as const, audit_log_id: audit.id };
}

export async function resolveUnrouted(input: {
  callbackId: string;
  platformCode: string;
  reason: string;
  actorId: string;
  createPrefixRule?: boolean;
  prefix?: string | null;
  ip?: string | null;
}) {
  const callback = await getInboundCallbackById(input.callbackId);
  if (!callback || callback.routing_status !== "unrouted") {
    return { ok: false as const, error: "not_unrouted" };
  }
  const platform = await getPlatformByCode(input.platformCode);
  if (!platform) return { ok: false as const, error: "platform_not_found" };

  if (callback.payment_transaction_id) {
    await assignTransactionPlatform(callback.payment_transaction_id, platform.id);
  }
  await updateInboundCallbackProcessing(callback.id, {
    platform_id: platform.id,
    routing_status: "overridden",
    processing_status: "processed",
    processed: true,
  });

  if (callback.payment_transaction_id && callback.normalized_status) {
    const tx = await getPaymentTransactionById(callback.payment_transaction_id);
    const eventType = eventTypeForStatus(callback.normalized_status as NormalizedStatus);
    if (tx && eventType) {
      const eventId = randomUUID();
      await insertDeliveryJob({
        event_id: eventId,
        payment_transaction_id: tx.id,
        inbound_callback_id: callback.id,
        platform_id: platform.id,
        event_type: eventType,
        normalized_status: callback.normalized_status,
        payload: {
          event_id: eventId,
          event_type: eventType,
          platform: { code: platform.code, domain: platform.domain },
          data: {
            order_id: tx.order_id,
            status: tx.normalized_status,
            amount: tx.gross_amount,
            currency: tx.currency,
          },
        },
        target_url: platform.webhook_url,
        max_attempts: platform.max_delivery_attempts,
      });
    }
  }

  if (input.createPrefixRule && callback.order_id) {
    const pattern = (input.prefix?.trim() || callback.order_id.split("-")[0] + "-").slice(0, 200);
    try {
      await insertRoutingRule({
        platform_id: platform.id,
        vendor_id: null,
        match_type: input.prefix ? "prefix" : "exact",
        pattern: input.prefix ? pattern : callback.order_id,
        priority: 50,
        is_active: true,
        description: `Dibuat otomatis dari unrouted ${callback.order_id}`,
      });
      cacheInvalidate("rules");
    } catch {
      // rule may already exist
    }
  }

  const audit = await insertAuditLog({
    action: "override_routing",
    actor_type: "admin",
    actor_id: input.actorId,
    reason: input.reason,
    inbound_callback_id: callback.id,
    payment_transaction_id: callback.payment_transaction_id,
    platform_id: platform.id,
    previous_state: { routing_status: "unrouted" },
    new_state: { routing_status: "overridden", platform_code: platform.code },
    ip_address: input.ip ?? null,
  });

  return { ok: true as const, audit_log_id: audit.id };
}
