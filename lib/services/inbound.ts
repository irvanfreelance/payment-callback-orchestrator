import { randomUUID } from "node:crypto";
import { canTransition, eventTypeForStatus, shouldDeliver, type NormalizedStatus } from "@/lib/domain/status";
import { cacheGet, cacheSet } from "@/lib/cache";
import { getPaymentVendorByCode } from "@/lib/db/queries/payment-vendors";
import { listActiveCredentialsByVendor } from "@/lib/db/queries/vendor-credentials";
import {
  insertInboundCallback,
  updateInboundCallbackProcessing,
} from "@/lib/db/queries/inbound-callbacks";
import {
  getPaymentTransactionByOrder,
  incrementCallbackCount,
  upsertPaymentTransaction,
} from "@/lib/db/queries/payment-transactions";
import { resolveRoutingRule } from "@/lib/db/queries/routing-rules";
import { getPlatformById } from "@/lib/db/queries/platforms";
import { insertDeliveryJob } from "@/lib/db/queries/delivery-jobs";
import { tryResolveSecret } from "@/lib/security/secrets";
import { getAdapter } from "@/lib/vendors/midtrans";
import type { InboundRequest, VendorCredentialRecord } from "@/lib/vendors/types";

export type InboundResult = {
  status: number;
  body: Record<string, string>;
};

function parsePayload(rawBody: string, contentType: string): Record<string, unknown> | null {
  if (contentType.includes("application/json") || rawBody.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(rawBody) as unknown;
      if (!parsed || typeof parsed !== "object") return null;
      return parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawBody);
    const obj: Record<string, unknown> = { _raw: rawBody, _content_type: contentType };
    for (const [k, v] of params.entries()) obj[k] = v;
    return obj;
  }
  return { _raw: rawBody, _content_type: contentType };
}

function headersToObject(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

async function cachedVendor(code: string) {
  const key = `vendor:${code}`;
  const hit = cacheGet<Awaited<ReturnType<typeof getPaymentVendorByCode>>>(key);
  if (hit) return hit;
  const vendor = await getPaymentVendorByCode(code);
  if (vendor) cacheSet(key, vendor, 45_000);
  return vendor;
}

async function cachedCredentials(vendorId: string) {
  const key = `creds:${vendorId}`;
  const hit = cacheGet<VendorCredentialRecord[]>(key);
  if (hit) return hit;
  const rows = await listActiveCredentialsByVendor(vendorId);
  cacheSet(key, rows, 45_000);
  return rows;
}

function buildWebhookPayload(input: {
  eventId: string;
  eventType: string;
  platformCode: string;
  platformDomain: string;
  vendorCode: string;
  environment: string;
  event: {
    vendorTransactionId: string | null;
    vendorStatus: string;
    vendorStatusCode?: string;
    fraudStatus?: string | null;
    orderId: string;
    normalizedStatus: string;
    previousStatus: string | null;
    amount: string;
    currency: string;
    paymentMethod?: string;
    paymentChannel?: string;
    paidAt?: string | null;
  };
}) {
  return {
    event_id: input.eventId,
    event_type: input.eventType,
    occurred_at: new Date().toISOString(),
    sent_at: new Date().toISOString(),
    platform: { code: input.platformCode, domain: input.platformDomain },
    vendor: {
      code: input.vendorCode,
      environment: input.environment,
      transaction_id: input.event.vendorTransactionId,
      status: input.event.vendorStatus,
      status_code: input.event.vendorStatusCode ?? null,
      fraud_status: input.event.fraudStatus ?? null,
    },
    data: {
      order_id: input.event.orderId,
      status: input.event.normalizedStatus,
      previous_status: input.event.previousStatus,
      amount: input.event.amount,
      currency: input.event.currency,
      payment_method: input.event.paymentMethod ?? null,
      payment_channel: input.event.paymentChannel ?? null,
      paid_at: input.event.paidAt ?? null,
    },
  };
}

export async function handleInboundCallback(input: {
  vendorCode: string;
  rawBody: string;
  contentType: string;
  headers: Headers;
  sourceIp: string | null;
  startedAt: number;
}): Promise<InboundResult> {
  const vendor = await cachedVendor(input.vendorCode);
  if (!vendor || !vendor.is_active) {
    return { status: 404, body: { status: "unknown_vendor" } };
  }

  const adapter = getAdapter(vendor.adapter_key);
  if (!adapter) {
    return { status: 404, body: { status: "unknown_vendor" } };
  }

  const payload = parsePayload(input.rawBody, input.contentType);
  if (!payload) {
    return { status: 400, body: { status: "bad_request" } };
  }

  const req: InboundRequest = {
    headers: headersToObject(input.headers),
    payload,
    rawBody: input.rawBody,
    contentType: input.contentType,
  };

  const credentials = await cachedCredentials(vendor.id);
  let matched: VendorCredentialRecord | null = adapter.resolveCredential(req, credentials);
  let signatureValid = false;

  const tryCredential = (credential: VendorCredentialRecord) => {
    const secret = tryResolveSecret(credential.secret_ref);
    if (!secret) return false;
    return adapter.verifySignature(req, credential, secret);
  };

  if (matched && tryCredential(matched)) {
    signatureValid = true;
  } else {
    for (const credential of credentials) {
      if (tryCredential(credential)) {
        matched = credential;
        signatureValid = true;
        break;
      }
    }
  }

  const orderId = adapter.extractOrderId(payload);
  const idempotencyKey = signatureValid
    ? adapter.buildIdempotencyKey(payload)
    : `invalid:${randomUUID()}`;

  let normalized = null as ReturnType<typeof adapter.normalize> | null;
  if (signatureValid) {
    try {
      normalized = adapter.normalize(payload);
    } catch {
      return { status: 400, body: { status: "bad_request" } };
    }
  }

  const inserted = await insertInboundCallback({
    vendor_id: vendor.id,
    vendor_credential_id: matched?.id ?? null,
    order_id: orderId,
    vendor_transaction_id: normalized?.vendorTransactionId ?? null,
    vendor_status: normalized?.vendorStatus ?? null,
    vendor_status_code: normalized?.vendorStatusCode ?? null,
    normalized_status: normalized?.normalizedStatus ?? null,
    idempotency_key: idempotencyKey,
    is_duplicate: false,
    signature_valid: signatureValid,
    content_type: input.contentType || "application/json",
    raw_headers: req.headers,
    raw_payload: payload,
    source_ip: input.sourceIp,
    processing_status: signatureValid ? "received" : "rejected",
    routing_status: signatureValid ? "pending" : "not_applicable",
  });

  if (!signatureValid) {
    if (inserted) {
      await updateInboundCallbackProcessing(inserted.id, {
        processing_status: "rejected",
        routing_status: "not_applicable",
        http_status_acked: 401,
        ack_latency_ms: Date.now() - input.startedAt,
        processed: true,
      });
    }
    return { status: 401, body: { status: "invalid_signature" } };
  }

  if (!inserted) {
    await insertInboundCallback({
      vendor_id: vendor.id,
      vendor_credential_id: matched?.id ?? null,
      order_id: orderId,
      vendor_transaction_id: normalized?.vendorTransactionId ?? null,
      vendor_status: normalized?.vendorStatus ?? null,
      vendor_status_code: normalized?.vendorStatusCode ?? null,
      normalized_status: normalized?.normalizedStatus ?? null,
      idempotency_key: idempotencyKey,
      is_duplicate: true,
      signature_valid: true,
      content_type: input.contentType || "application/json",
      raw_headers: req.headers,
      raw_payload: payload,
      source_ip: input.sourceIp,
      processing_status: "duplicate",
      routing_status: "not_applicable",
    });
    return { status: 200, body: { status: "ok" } };
  }

  if (!normalized || !matched || !orderId) {
    await updateInboundCallbackProcessing(inserted.id, {
      processing_status: "failed",
      processing_error: "payload_incomplete",
      processed: true,
    });
    return { status: 400, body: { status: "bad_request" } };
  }

  try {
    const existing = await getPaymentTransactionByOrder(matched.id, orderId);
    const currentStatus = (existing?.normalized_status ?? "PENDING") as NormalizedStatus;
    const incoming = normalized.normalizedStatus;
    const isNew = !existing;
    const allowed = isNew || canTransition(currentStatus, incoming);

    if (!allowed) {
      if (existing) await incrementCallbackCount(existing.id, inserted.id);
      await updateInboundCallbackProcessing(inserted.id, {
        payment_transaction_id: existing?.id ?? null,
        platform_id: existing?.platform_id ?? null,
        processing_status: "ignored",
        routing_status: existing?.platform_id ? "routed" : "pending",
        http_status_acked: 200,
        ack_latency_ms: Date.now() - input.startedAt,
        processed: true,
      });
      return { status: 200, body: { status: "ok" } };
    }

    const rule = await resolveRoutingRule(orderId, vendor.id);
    let routingStatus = rule ? "routed" : "unrouted";
    let platformId = rule?.platform_id ?? existing?.platform_id ?? null;

    if (existing?.platform_id && rule && existing.platform_id !== rule.platform_id) {
      routingStatus = "conflict";
      platformId = existing.platform_id;
    }

    const tx = await upsertPaymentTransaction({
      vendor_id: vendor.id,
      vendor_credential_id: matched.id,
      platform_id: routingStatus === "unrouted" ? existing?.platform_id ?? null : platformId,
      order_id: orderId,
      vendor_transaction_id: normalized.vendorTransactionId,
      normalized_status: incoming,
      previous_status: existing?.normalized_status ?? null,
      vendor_status: normalized.vendorStatus,
      vendor_status_code: normalized.vendorStatusCode ?? null,
      fraud_status: normalized.fraudStatus ?? null,
      payment_method: normalized.paymentMethod ?? null,
      payment_channel: normalized.paymentChannel ?? null,
      gross_amount: normalized.amount,
      currency: normalized.currency,
      paid_at: incoming === "PAID" ? normalized.paidAt ?? new Date().toISOString() : existing?.paid_at ?? null,
      expires_at: normalized.expiresAt ?? null,
      last_inbound_callback_id: inserted.id,
    });

    await updateInboundCallbackProcessing(inserted.id, {
      platform_id: tx.platform_id,
      routing_rule_id: rule?.id ?? null,
      payment_transaction_id: tx.id,
      processing_status: "processed",
      routing_status: routingStatus,
      processed: true,
    });

    if (routingStatus === "routed" && tx.platform_id) {
      const platform = await getPlatformById(tx.platform_id);
      const eventType = eventTypeForStatus(incoming);
      if (platform && eventType && shouldDeliver(incoming, platform.notify_pending)) {
        const eventId = randomUUID();
        await insertDeliveryJob({
          event_id: eventId,
          payment_transaction_id: tx.id,
          inbound_callback_id: inserted.id,
          platform_id: platform.id,
          event_type: eventType,
          normalized_status: incoming,
          payload: buildWebhookPayload({
            eventId,
            eventType,
            platformCode: platform.code,
            platformDomain: platform.domain,
            vendorCode: vendor.code,
            environment: matched.environment,
            event: {
              vendorTransactionId: normalized.vendorTransactionId,
              vendorStatus: normalized.vendorStatus,
              vendorStatusCode: normalized.vendorStatusCode,
              fraudStatus: normalized.fraudStatus,
              orderId,
              normalizedStatus: incoming,
              previousStatus: existing?.normalized_status ?? null,
              amount: normalized.amount,
              currency: normalized.currency,
              paymentMethod: normalized.paymentMethod,
              paymentChannel: normalized.paymentChannel,
              paidAt: normalized.paidAt,
            },
          }),
          target_url: platform.webhook_url,
          max_attempts: platform.max_delivery_attempts,
        });
      }
    }
  } catch (err) {
    await updateInboundCallbackProcessing(inserted.id, {
      processing_status: "failed",
      processing_error: err instanceof Error ? err.message : "processing_failed",
      processed: true,
    });
    return { status: 503, body: { status: "unavailable" } };
  }

  return { status: 200, body: { status: "ok" } };
}
