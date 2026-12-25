import { isDatabaseConfigured, withTransaction } from "@/lib/db/client";
import { listActiveCredentialsForVendor } from "@/lib/db/queries/vendor-credentials";
import { getPaymentVendorByCode } from "@/lib/db/queries/payment-vendors";
import {
  insertDuplicateOrRejected,
  insertInboundCallback,
  updateInboundProcessing,
} from "@/lib/db/queries/inbound-callbacks";
import {
  bumpCallbackCount,
  getTransactionByCredentialOrder,
  upsertPaymentTransaction,
} from "@/lib/db/queries/payment-transactions";
import { insertDeliveryJob } from "@/lib/db/queries/delivery-jobs";
import { getPlatformById } from "@/lib/db/queries/platforms";
import { resolveRoutingRule } from "@/lib/db/queries/routing-rules";
import { resolveSecret } from "@/lib/security/secrets";
import { getAdapter } from "@/lib/vendors";
import { canTransition, eventTypeForStatus, shouldNotify } from "@/lib/vendors/midtrans";
import type { NormalizedStatus } from "@/lib/vendors/types";
import { cacheGet, cacheSet } from "@/lib/cache";
import { sanitizeIp } from "@/lib/api/params";
import {
  isMidtransDashboardTestOrderId,
  isValidOrderId,
  midtransTestNotificationAck,
} from "@/lib/vendors/order-id";

export type InboundResult = {
  status: number;
  body: Record<string, string | boolean>;
};

function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return sanitizeIp(forwarded.split(",")[0]?.trim() ?? null);
  return sanitizeIp(headers.get("x-real-ip"));
}

function headersToJson(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "authorization" || lower === "cookie") {
      out[lower] = "***";
    } else {
      out[lower] = value;
    }
  });
  return out;
}

async function loadVendor(code: string) {
  const cached = cacheGet<Awaited<ReturnType<typeof getPaymentVendorByCode>>>(`vendor:${code}`);
  if (cached) return cached;
  const vendor = await getPaymentVendorByCode(code);
  if (vendor) cacheSet(`vendor:${code}`, vendor, 30_000);
  return vendor;
}

export async function handleInboundCallback(input: {
  vendorCode: string;
  rawBody: string;
  contentType: string;
  headers: Headers;
}): Promise<InboundResult> {
  const started = Date.now();
  if (!isDatabaseConfigured()) {
    return { status: 503, body: { status: "unavailable" } };
  }
  const vendor = await loadVendor(input.vendorCode);
  if (!vendor || !vendor.is_active) {
    return { status: 404, body: { status: "unknown_vendor" } };
  }

  const adapter = getAdapter(vendor.adapter_key);
  if (!adapter) {
    return { status: 404, body: { status: "unknown_vendor" } };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    return { status: 400, body: { status: "bad_request" } };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { status: 400, body: { status: "bad_request" } };
  }
  const raw = payload as Record<string, unknown>;
  if (
    typeof raw.order_id !== "string" ||
    typeof raw.status_code !== "string" ||
    typeof raw.gross_amount !== "string" ||
    typeof raw.signature_key !== "string" ||
    typeof raw.transaction_status !== "string"
  ) {
    return { status: 400, body: { status: "missing_fields" } };
  }
  if (!isValidOrderId(raw.order_id)) {
    return { status: 400, body: { status: "invalid_order_id" } };
  }

  const credentials = await listActiveCredentialsForVendor(vendor.id);
  let matched = credentials[0] ?? null;
  let signatureValid = false;
  for (const credential of credentials) {
    try {
      const secret = resolveSecret(credential.secret_ref);
      if (adapter.verifySignature(payload, secret)) {
        matched = credential;
        signatureValid = true;
        break;
      }
    } catch {
      // Credential env belum terpasang; coba kandidat berikutnya.
    }
  }

  const normalized = adapter.normalize(payload);
  const idempotencyKey = signatureValid
    ? adapter.buildIdempotencyKey(payload)
    : `invalid:${vendor.code}:${Date.now()}:${Math.random().toString(16).slice(2)}`;

  if (signatureValid && vendor.adapter_key === "midtrans" && isMidtransDashboardTestOrderId(raw.order_id)) {
    console.info("midtrans_test_notification", { order_id: raw.order_id });
    return midtransTestNotificationAck(raw.order_id);
  }

  try {
    const result = await withTransaction(async (client) => {
      if (!signatureValid) {
        await insertDuplicateOrRejected(client, {
          vendor_id: vendor.id,
          vendor_credential_id: matched?.id ?? null,
          order_id: adapter.extractOrderId(payload),
          vendor_transaction_id: normalized.vendorTransactionId,
          vendor_status: normalized.vendorStatus,
          vendor_status_code: normalized.vendorStatusCode ?? null,
          normalized_status: normalized.normalizedStatus,
          idempotency_key: idempotencyKey,
          signature_valid: false,
          content_type: input.contentType,
          raw_headers: headersToJson(input.headers),
          raw_payload: payload,
          source_ip: clientIp(input.headers),
          processing_status: "rejected",
          routing_status: "not_applicable",
        });
        return { status: 401, body: { status: "invalid_signature" } } satisfies InboundResult;
      }

      const inserted = await insertInboundCallback(client, {
        vendor_id: vendor.id,
        vendor_credential_id: matched?.id ?? null,
        order_id: normalized.orderId,
        vendor_transaction_id: normalized.vendorTransactionId,
        vendor_status: normalized.vendorStatus,
        vendor_status_code: normalized.vendorStatusCode ?? null,
        normalized_status: normalized.normalizedStatus,
        idempotency_key: idempotencyKey,
        signature_valid: true,
        content_type: input.contentType,
        raw_headers: headersToJson(input.headers),
        raw_payload: payload,
        source_ip: clientIp(input.headers),
        processing_status: "received",
        routing_status: "pending",
      });

      if (!inserted) {
        await insertDuplicateOrRejected(client, {
          vendor_id: vendor.id,
          vendor_credential_id: matched?.id ?? null,
          order_id: normalized.orderId,
          vendor_transaction_id: normalized.vendorTransactionId,
          vendor_status: normalized.vendorStatus,
          vendor_status_code: normalized.vendorStatusCode ?? null,
          normalized_status: normalized.normalizedStatus,
          idempotency_key: idempotencyKey,
          is_duplicate: true,
          signature_valid: true,
          content_type: input.contentType,
          raw_headers: headersToJson(input.headers),
          raw_payload: payload,
          source_ip: clientIp(input.headers),
          processing_status: "duplicate",
          routing_status: "not_applicable",
        });
        return { status: 200, body: { status: "ok" } } satisfies InboundResult;
      }

      if (!matched) {
        await updateInboundProcessing(client, inserted.id, {
          processing_status: "failed",
          routing_status: "not_applicable",
        });
        return { status: 200, body: { status: "ok" } } satisfies InboundResult;
      }

      const existing = await getTransactionByCredentialOrder(client, matched.id, normalized.orderId);
      if (existing && !canTransition(existing.normalized_status as NormalizedStatus, normalized.normalizedStatus)) {
        await bumpCallbackCount(client, existing.id, inserted.id);
        await updateInboundProcessing(client, inserted.id, {
          payment_transaction_id: existing.id,
          platform_id: existing.platform_id,
          processing_status: "ignored",
          routing_status: existing.platform_id ? "routed" : "unrouted",
          http_status_acked: 200,
          ack_latency_ms: Date.now() - started,
        });
        return { status: 200, body: { status: "ok" } } satisfies InboundResult;
      }

      const rule = await resolveRoutingRule(normalized.orderId, vendor.id);
      let routingStatus = rule ? "routed" : "unrouted";
      let platformId = rule?.platform_id ?? existing?.platform_id ?? null;
      if (existing?.platform_id && rule && existing.platform_id !== rule.platform_id) {
        routingStatus = "conflict";
        platformId = existing.platform_id;
      }

      const tx = await upsertPaymentTransaction(client, {
        vendor_id: vendor.id,
        vendor_credential_id: matched.id,
        platform_id: platformId,
        order_id: normalized.orderId,
        vendor_transaction_id: normalized.vendorTransactionId,
        normalized_status: normalized.normalizedStatus,
        previous_status: existing?.normalized_status ?? null,
        vendor_status: normalized.vendorStatus,
        vendor_status_code: normalized.vendorStatusCode ?? null,
        fraud_status: normalized.fraudStatus ?? null,
        payment_method: normalized.paymentMethod ?? null,
        payment_channel: normalized.paymentChannel ?? null,
        gross_amount: normalized.amount,
        currency: normalized.currency,
        paid_at: normalized.paidAt ?? (normalized.normalizedStatus === "PAID" ? new Date().toISOString() : null),
        expires_at: normalized.expiresAt ?? null,
        last_inbound_callback_id: inserted.id,
      });

      await updateInboundProcessing(client, inserted.id, {
        platform_id: platformId,
        routing_rule_id: rule?.id ?? null,
        payment_transaction_id: tx.id,
        processing_status: "processed",
        routing_status: routingStatus,
        http_status_acked: 200,
        ack_latency_ms: Date.now() - started,
      });

      if (routingStatus === "routed" && platformId) {
        const platform = await getPlatformById(platformId);
        if (platform && shouldNotify(normalized.normalizedStatus, platform.notify_pending)) {
          const eventType = eventTypeForStatus(normalized.normalizedStatus);
          await insertDeliveryJob(client, {
            payment_transaction_id: tx.id,
            inbound_callback_id: inserted.id,
            platform_id: platform.id,
            event_type: eventType,
            normalized_status: normalized.normalizedStatus,
            target_url: platform.webhook_url,
            max_attempts: platform.max_delivery_attempts,
            payload: {
              event_type: eventType,
              platform: { code: platform.code, domain: platform.domain },
              vendor: {
                code: vendor.code,
                environment: matched.environment,
                transaction_id: normalized.vendorTransactionId,
                status: normalized.vendorStatus,
                status_code: normalized.vendorStatusCode,
                fraud_status: normalized.fraudStatus,
              },
              data: {
                order_id: normalized.orderId,
                status: normalized.normalizedStatus,
                previous_status: existing?.normalized_status ?? null,
                amount: normalized.amount,
                currency: normalized.currency,
                payment_method: normalized.paymentMethod,
                payment_channel: normalized.paymentChannel,
                paid_at: normalized.paidAt,
              },
            },
          });
        }
      }

      return { status: 200, body: { status: "ok" } } satisfies InboundResult;
    });
    return result;
  } catch (error) {
    console.error("inbound_persist_failed", error);
    return { status: 503, body: { status: "unavailable" } };
  }
}
