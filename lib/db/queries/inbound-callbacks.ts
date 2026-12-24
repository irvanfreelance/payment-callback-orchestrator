import { clientQuery, query, queryOne } from "@/lib/db/client";
import type { PoolClient } from "@neondatabase/serverless";

export type InboundCallbackRow = {
  id: string;
  vendor_id: string;
  vendor_code: string;
  vendor_credential_id: string | null;
  platform_id: string | null;
  platform_code: string | null;
  routing_rule_id: string | null;
  payment_transaction_id: string | null;
  order_id: string | null;
  vendor_transaction_id: string | null;
  vendor_status: string | null;
  vendor_status_code: string | null;
  normalized_status: string | null;
  idempotency_key: string;
  is_duplicate: boolean;
  signature_valid: boolean;
  raw_headers: Record<string, unknown>;
  raw_payload: Record<string, unknown>;
  source_ip: string | null;
  processing_status: string;
  routing_status: string;
  received_at: string;
  processed_at: string | null;
  gross_amount: string | null;
};

export async function insertInboundCallback(
  client: PoolClient,
  input: {
    vendor_id: string;
    vendor_credential_id: string | null;
    order_id: string | null;
    vendor_transaction_id: string | null;
    vendor_status: string | null;
    vendor_status_code: string | null;
    normalized_status: string | null;
    idempotency_key: string;
    signature_valid: boolean;
    content_type: string;
    raw_headers: unknown;
    raw_payload: unknown;
    source_ip: string | null;
    processing_status: string;
    routing_status: string;
    is_duplicate?: boolean;
  },
): Promise<{ id: string } | null> {
  const rows = await clientQuery<{ id: string }>(
    client,
    `INSERT INTO inbound_callbacks (
        vendor_id, vendor_credential_id, order_id, vendor_transaction_id, vendor_status, vendor_status_code,
        normalized_status, idempotency_key, is_duplicate, signature_valid, content_type, raw_headers, raw_payload,
        source_ip, processing_status, routing_status
     ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::inet,$15,$16
     )
     ON CONFLICT (vendor_id, idempotency_key) WHERE is_duplicate = FALSE AND signature_valid = TRUE
     DO NOTHING
     RETURNING id`,
    [
      input.vendor_id,
      input.vendor_credential_id,
      input.order_id,
      input.vendor_transaction_id,
      input.vendor_status,
      input.vendor_status_code,
      input.normalized_status,
      input.idempotency_key,
      input.is_duplicate ?? false,
      input.signature_valid,
      input.content_type,
      JSON.stringify(input.raw_headers ?? {}),
      JSON.stringify(input.raw_payload ?? {}),
      input.source_ip,
      input.processing_status,
      input.routing_status,
    ],
  );
  return rows[0] ?? null;
}

export async function insertDuplicateOrRejected(
  client: PoolClient,
  input: Parameters<typeof insertInboundCallback>[1],
): Promise<{ id: string }> {
  const rows = await clientQuery<{ id: string }>(
    client,
    `INSERT INTO inbound_callbacks (
        vendor_id, vendor_credential_id, order_id, vendor_transaction_id, vendor_status, vendor_status_code,
        normalized_status, idempotency_key, is_duplicate, signature_valid, content_type, raw_headers, raw_payload,
        source_ip, processing_status, routing_status, processed_at
     ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::inet,$15,$16, now()
     ) RETURNING id`,
    [
      input.vendor_id,
      input.vendor_credential_id,
      input.order_id,
      input.vendor_transaction_id,
      input.vendor_status,
      input.vendor_status_code,
      input.normalized_status,
      input.idempotency_key,
      input.is_duplicate ?? false,
      input.signature_valid,
      input.content_type,
      JSON.stringify(input.raw_headers ?? {}),
      JSON.stringify(input.raw_payload ?? {}),
      input.source_ip,
      input.processing_status,
      input.routing_status,
    ],
  );
  return rows[0];
}

export async function updateInboundProcessing(
  client: PoolClient,
  id: string,
  patch: {
    platform_id?: string | null;
    routing_rule_id?: string | null;
    payment_transaction_id?: string | null;
    processing_status: string;
    routing_status: string;
    http_status_acked?: number;
    ack_latency_ms?: number;
  },
): Promise<void> {
  await clientQuery(
    client,
    `UPDATE inbound_callbacks
     SET platform_id = COALESCE($2, platform_id),
         routing_rule_id = COALESCE($3, routing_rule_id),
         payment_transaction_id = COALESCE($4, payment_transaction_id),
         processing_status = $5,
         routing_status = $6,
         http_status_acked = COALESCE($7, http_status_acked),
         ack_latency_ms = COALESCE($8, ack_latency_ms),
         processed_at = now()
     WHERE id = $1`,
    [
      id,
      patch.platform_id ?? null,
      patch.routing_rule_id ?? null,
      patch.payment_transaction_id ?? null,
      patch.processing_status,
      patch.routing_status,
      patch.http_status_acked ?? null,
      patch.ack_latency_ms ?? null,
    ],
  );
}

export async function listInboundCallbacks(params: {
  orderId: string | null;
  platformCode: string | null;
  limit: number;
  cursorCreatedAt: string | null;
  cursorId: string | null;
}): Promise<InboundCallbackRow[]> {
  return query<InboundCallbackRow>(
    `SELECT ic.id, ic.vendor_id, v.code AS vendor_code, ic.vendor_credential_id, ic.platform_id, p.code AS platform_code,
            ic.routing_rule_id, ic.payment_transaction_id, ic.order_id, ic.vendor_transaction_id, ic.vendor_status,
            ic.vendor_status_code, ic.normalized_status, ic.idempotency_key, ic.is_duplicate, ic.signature_valid,
            ic.raw_headers, ic.raw_payload, ic.source_ip::text, ic.processing_status, ic.routing_status,
            ic.received_at, ic.processed_at, pt.gross_amount::text
     FROM inbound_callbacks ic
     JOIN payment_vendors v ON v.id = ic.vendor_id
     LEFT JOIN platforms p ON p.id = ic.platform_id
     LEFT JOIN payment_transactions pt ON pt.id = ic.payment_transaction_id
     WHERE ($1::text IS NULL OR ic.order_id ILIKE $1 || '%')
       AND ($2::text IS NULL OR p.code = $2)
       AND ($3::timestamptz IS NULL OR (ic.received_at, ic.id) < ($3::timestamptz, $4::uuid))
     ORDER BY ic.received_at DESC, ic.id DESC
     LIMIT $5`,
    [params.orderId, params.platformCode, params.cursorCreatedAt, params.cursorId, params.limit],
  );
}

export async function getInboundCallbackById(id: string): Promise<InboundCallbackRow | null> {
  return queryOne<InboundCallbackRow>(
    `SELECT ic.id, ic.vendor_id, v.code AS vendor_code, ic.vendor_credential_id, ic.platform_id, p.code AS platform_code,
            ic.routing_rule_id, ic.payment_transaction_id, ic.order_id, ic.vendor_transaction_id, ic.vendor_status,
            ic.vendor_status_code, ic.normalized_status, ic.idempotency_key, ic.is_duplicate, ic.signature_valid,
            ic.raw_headers, ic.raw_payload, ic.source_ip::text, ic.processing_status, ic.routing_status,
            ic.received_at, ic.processed_at, pt.gross_amount::text
     FROM inbound_callbacks ic
     JOIN payment_vendors v ON v.id = ic.vendor_id
     LEFT JOIN platforms p ON p.id = ic.platform_id
     LEFT JOIN payment_transactions pt ON pt.id = ic.payment_transaction_id
     WHERE ic.id = $1`,
    [id],
  );
}

export async function listUnroutedCallbacks(): Promise<InboundCallbackRow[]> {
  return query<InboundCallbackRow>(
    `SELECT ic.id, ic.vendor_id, v.code AS vendor_code, ic.vendor_credential_id, ic.platform_id, p.code AS platform_code,
            ic.routing_rule_id, ic.payment_transaction_id, ic.order_id, ic.vendor_transaction_id, ic.vendor_status,
            ic.vendor_status_code, ic.normalized_status, ic.idempotency_key, ic.is_duplicate, ic.signature_valid,
            ic.raw_headers, ic.raw_payload, ic.source_ip::text, ic.processing_status, ic.routing_status,
            ic.received_at, ic.processed_at, pt.gross_amount::text
     FROM inbound_callbacks ic
     JOIN payment_vendors v ON v.id = ic.vendor_id
     LEFT JOIN platforms p ON p.id = ic.platform_id
     LEFT JOIN payment_transactions pt ON pt.id = ic.payment_transaction_id
     WHERE ic.routing_status = 'unrouted'
     ORDER BY ic.received_at DESC`,
  );
}

export async function markCallbackOverridden(
  client: PoolClient,
  id: string,
  platformId: string,
  transactionId: string | null,
): Promise<void> {
  await clientQuery(
    client,
    `UPDATE inbound_callbacks
     SET platform_id = $2,
         payment_transaction_id = COALESCE($3, payment_transaction_id),
         routing_status = 'overridden',
         processing_status = 'processed',
         processed_at = now()
     WHERE id = $1`,
    [id, platformId, transactionId],
  );
}
