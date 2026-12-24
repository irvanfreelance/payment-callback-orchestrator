import { withTransaction } from "@/lib/db/client";
import { getInboundCallbackById, markCallbackOverridden } from "@/lib/db/queries/inbound-callbacks";
import { assignTransactionPlatform, getPaymentTransactionById } from "@/lib/db/queries/payment-transactions";
import { getPlatformByCode } from "@/lib/db/queries/platforms";
import { insertDeliveryJob } from "@/lib/db/queries/delivery-jobs";
import { insertRoutingRule } from "@/lib/db/queries/routing-rules";
import { insertAuditLog } from "@/lib/db/queries/replay-audit-logs";
import { eventTypeForStatus, shouldNotify } from "@/lib/vendors/midtrans";
import type { NormalizedStatus } from "@/lib/vendors/types";

export async function resolveUnrouted(input: {
  callbackId: string;
  platformCode: string;
  reason: string;
  actorId: string;
  createPrefixRule: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const callback = await getInboundCallbackById(input.callbackId);
  if (!callback || callback.routing_status !== "unrouted") {
    return { ok: false, error: "not_unrouted" };
  }
  const platform = await getPlatformByCode(input.platformCode);
  if (!platform) return { ok: false, error: "unknown_platform" };

  await withTransaction(async (client) => {
    if (callback.payment_transaction_id) {
      await assignTransactionPlatform(client, callback.payment_transaction_id, platform.id);
    }
    await markCallbackOverridden(client, callback.id, platform.id, callback.payment_transaction_id);

    if (input.createPrefixRule && callback.order_id) {
      const prefix = callback.order_id.includes("-")
        ? `${callback.order_id.split("-")[0]}-`
        : callback.order_id;
      await insertRoutingRule(
        {
          platform_id: platform.id,
          match_type: "prefix",
          pattern: prefix,
          priority: 90,
          description: `Rule otomatis dari unrouted ${callback.order_id}`,
        },
        client,
      );
    }

    if (callback.payment_transaction_id && callback.normalized_status) {
      const tx = await getPaymentTransactionById(callback.payment_transaction_id, client);
      const status = (callback.normalized_status ?? "PAID") as NormalizedStatus;
      if (tx && shouldNotify(status, platform.notify_pending)) {
        const eventType = eventTypeForStatus(status);
        await insertDeliveryJob(client, {
          payment_transaction_id: tx.id,
          inbound_callback_id: callback.id,
          platform_id: platform.id,
          event_type: eventType,
          normalized_status: status,
          target_url: platform.webhook_url,
          max_attempts: platform.max_delivery_attempts,
          payload: {
            event_type: eventType,
            platform: { code: platform.code, domain: platform.domain },
            data: {
              order_id: callback.order_id,
              status,
              amount: tx.gross_amount,
              currency: tx.currency,
            },
          },
        });
      }
    }

    await insertAuditLog(client, {
      action: "override_routing",
      actor_type: "admin",
      actor_id: input.actorId,
      reason: input.reason,
      inbound_callback_id: callback.id,
      payment_transaction_id: callback.payment_transaction_id,
      platform_id: platform.id,
      previous_state: { routing_status: "unrouted" },
      new_state: { routing_status: "overridden", platform_code: platform.code },
    });
  });

  return { ok: true };
}
