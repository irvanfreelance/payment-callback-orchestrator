import { query, queryOne } from "@/lib/db/client";
import type { TimeIdCursor } from "@/lib/pagination/cursor";

export type InboundCallbackRow = {
  id: string;
  vendor_id: string;
  vendor_code: string;
  vendor_credential_id: string | null;
  platform_id: string | null;
  platform_code: string | null;
  routing_rule_id: string | null;
  payment_transaction_id: string | null;
  source: string;
  order_id: string | null;
  vendor_transaction_id: string | null;
  vendor_status: string | null;
  vendor_status_code: string | null;
  normalized_status: string | null;
  idempotency_key: string;
  is_duplicate: boolean;
  signature_valid: boolean;
  content_type: string;
  raw_headers: Record<string, unknown>;
  raw_payload: Record<string, unknown>;
  source_ip: string | null;
  http_status_acked: number | null;
  ack_latency_ms: number | null;
  processing_status: string;
  routing_status: string;
  processing_error: string | null;
  received_at: string;
  processed_at: string | null;
  gross_amount: string | null;
};

const SELECT = `
  SELECT ic.id, ic.vendor_id, v.code AS vendor_code, ic.vendor_credential_id, ic.platform_id,
         p.code AS platform_code, ic.routing_rule_id, ic.payment_transaction_id, ic.source,
         ic.order_id, ic.vendor_transaction_id, ic.vendor_status, ic.vendor_status_code,
         ic.normalized_status, ic.idempotency_key, ic.is_duplicate, ic.signature_valid,
         ic.content_type, ic.raw_headers, ic.raw_payload, ic.source_ip::text AS source_ip,
         ic.http_status_acked, ic.ack_latency_ms, ic.processing_status, ic.routing_status,
         ic.processing_error, ic.received_at, ic.processed_at,
         COALESCE(ic.raw_payload->>'gross_amount', pt.gross_amount::text) AS gross_amount
  FROM inbound_callbacks ic
  JOIN payment_vendors v ON v.id = ic.vendor_id
  LEFT JOIN platforms p ON p.id = ic.platform_id
  LEFT JOIN payment_transactions pt ON pt.id = ic.payment_transaction_id
`;

export async function insertInboundCallback(input: {
  vendor_id: string;
  vendor_credential_id: string | null;
  order_id: string | null;
  vendor_transaction_id: string | null;
  vendor_status: string | null;
  vendor_status_code: string | null;
  normalized_status: string | null;
  idempotency_key: string;
  is_duplicate: boolean;
  signature_valid: boolean;
  content_type: string;
  raw_headers: Record<string, unknown>;
  raw_payload: Record<string, unknown>;
  source_ip: string | null;
  processing_status: string;
  routing_status: string;
}): Promise<{ id: string } | null> {
  if (!input.is_duplicate && input.signature_valid) {
    return queryOne<{ id: string }>(
      `INSERT INTO inbound_callbacks (
          vendor_id, vendor_credential_id, order_id, vendor_transaction_id, vendor_status,
          vendor_status_code, normalized_status, idempotency_key, is_duplicate, signature_valid,
          content_type, raw_headers, raw_payload, source_ip, processing_status, routing_status
       ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, FALSE, TRUE, $9, $10::jsonb, $11::jsonb, $12::inet, $13, $14
       )
       ON CONFLICT (vendor_id, idempotency_key)
         WHERE is_duplicate = FALSE AND signature_valid = TRUE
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
        input.content_type,
        JSON.stringify(input.raw_headers),
        JSON.stringify(input.raw_payload),
        input.source_ip,
        input.processing_status,
        input.routing_status,
      ],
    );
  }

  return queryOne<{ id: string }>(
    `INSERT INTO inbound_callbacks (
        vendor_id, vendor_credential_id, order_id, vendor_transaction_id, vendor_status,
        vendor_status_code, normalized_status, idempotency_key, is_duplicate, signature_valid,
        content_type, raw_headers, raw_payload, source_ip, processing_status, routing_status
     ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14::inet, $15, $16
     )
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
      input.is_duplicate,
      input.signature_valid,
      input.content_type,
      JSON.stringify(input.raw_headers),
      JSON.stringify(input.raw_payload),
      input.source_ip,
      input.processing_status,
      input.routing_status,
    ],
  );
}

export async function updateInboundCallbackProcessing(
  id: string,
  input: {
    platform_id?: string | null;
    routing_rule_id?: string | null;
    payment_transaction_id?: string | null;
    processing_status?: string;
    routing_status?: string;
    processing_error?: string | null;
    http_status_acked?: number | null;
    ack_latency_ms?: number | null;
    processed?: boolean;
  },
): Promise<void> {
  await query(
    `UPDATE inbound_callbacks
     SET platform_id = COALESCE($2, platform_id),
         routing_rule_id = COALESCE($3, routing_rule_id),
         payment_transaction_id = COALESCE($4, payment_transaction_id),
         processing_status = COALESCE($5, processing_status),
         routing_status = COALESCE($6, routing_status),
         processing_error = COALESCE($7, processing_error),
         http_status_acked = COALESCE($8, http_status_acked),
         ack_latency_ms = COALESCE($9, ack_latency_ms),
         processed_at = CASE WHEN $10 THEN now() ELSE processed_at END
     WHERE id = $1`,
    [
      id,
      input.platform_id ?? null,
      input.routing_rule_id ?? null,
      input.payment_transaction_id ?? null,
      input.processing_status ?? null,
      input.routing_status ?? null,
      input.processing_error ?? null,
      input.http_status_acked ?? null,
      input.ack_latency_ms ?? null,
      input.processed ?? false,
    ],
  );
}

export async function getInboundCallbackById(id: string): Promise<InboundCallbackRow | null> {
  return queryOne<InboundCallbackRow>(`${SELECT} WHERE ic.id = $1`, [id]);
}

export async function listInboundCallbacks(params: {
  platform: string | null;
  vendor: string | null;
  status: string | null;
  q: string | null;
  from: string | null;
  to: string | null;
  routing_status: string | null;
  limit: number;
  cursor: TimeIdCursor | null;
}): Promise<InboundCallbackRow[]> {
  return query<InboundCallbackRow>(
    `${SELECT}
     WHERE ($1::text IS NULL OR p.code = $1)
       AND ($2::text IS NULL OR v.code = $2)
       AND ($3::text IS NULL OR ic.normalized_status = $3)
       AND ($4::text IS NULL OR ic.order_id = $4 OR ic.order_id LIKE $4 || '%')
       AND ($5::timestamptz IS NULL OR ic.received_at >= $5)
       AND ($6::timestamptz IS NULL OR ic.received_at < $6)
       AND ($7::text IS NULL OR ic.routing_status = $7)
       AND ($8::timestamptz IS NULL OR (ic.received_at, ic.id) < ($8::timestamptz, $9::uuid))
     ORDER BY ic.received_at DESC, ic.id DESC
     LIMIT $10`,
    [
      params.platform,
      params.vendor,
      params.status,
      params.q,
      params.from,
      params.to,
      params.routing_status,
      params.cursor?.createdAt ?? null,
      params.cursor?.id ?? null,
      params.limit,
    ],
  );
}

export async function listUnroutedCallbacks(limit: number, cursor: TimeIdCursor | null): Promise<InboundCallbackRow[]> {
  return listInboundCallbacks({
    platform: null,
    vendor: null,
    status: null,
    q: null,
    from: null,
    to: null,
    routing_status: "unrouted",
    limit,
    cursor,
  });
}

export async function countUnrouted(): Promise<number> {
  const row = await queryOne<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM inbound_callbacks WHERE routing_status = 'unrouted'`,
  );
  return Number(row?.count ?? 0);
}
