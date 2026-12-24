import { query, queryOne } from "@/lib/db/client";
import type { TimeIdCursor } from "@/lib/pagination/cursor";

export type ReplayAuditLogRow = {
  id: string;
  batch_id: string | null;
  action: string;
  actor_type: string;
  actor_id: string;
  reason: string;
  delivery_job_id: string | null;
  inbound_callback_id: string | null;
  payment_transaction_id: string | null;
  platform_id: string | null;
  platform_code: string | null;
  order_id: string | null;
  previous_state: Record<string, unknown>;
  new_state: Record<string, unknown>;
  request_id: string | null;
  ip_address: string | null;
  created_at: string;
};

export async function insertAuditLog(input: {
  batch_id?: string | null;
  action: string;
  actor_type: string;
  actor_id: string;
  reason: string;
  delivery_job_id?: string | null;
  inbound_callback_id?: string | null;
  payment_transaction_id?: string | null;
  platform_id?: string | null;
  previous_state: Record<string, unknown>;
  new_state: Record<string, unknown>;
  request_id?: string | null;
  ip_address?: string | null;
}): Promise<{ id: string }> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO replay_audit_logs (
        batch_id, action, actor_type, actor_id, reason, delivery_job_id, inbound_callback_id,
        payment_transaction_id, platform_id, previous_state, new_state, request_id, ip_address
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13::inet)
     RETURNING id`,
    [
      input.batch_id ?? null,
      input.action,
      input.actor_type,
      input.actor_id,
      input.reason,
      input.delivery_job_id ?? null,
      input.inbound_callback_id ?? null,
      input.payment_transaction_id ?? null,
      input.platform_id ?? null,
      JSON.stringify(input.previous_state),
      JSON.stringify(input.new_state),
      input.request_id ?? null,
      input.ip_address ?? null,
    ],
  );
  if (!row) throw new Error("insert_audit_failed");
  return row;
}

export async function listAuditLogs(params: {
  action: string | null;
  platform: string | null;
  batch_id: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  cursor: TimeIdCursor | null;
}): Promise<ReplayAuditLogRow[]> {
  return query<ReplayAuditLogRow>(
    `SELECT a.id, a.batch_id, a.action, a.actor_type, a.actor_id, a.reason, a.delivery_job_id,
            a.inbound_callback_id, a.payment_transaction_id, a.platform_id, p.code AS platform_code,
            COALESCE(pt.order_id, ic.order_id) AS order_id, a.previous_state, a.new_state,
            a.request_id, a.ip_address::text AS ip_address, a.created_at
     FROM replay_audit_logs a
     LEFT JOIN platforms p ON p.id = a.platform_id
     LEFT JOIN payment_transactions pt ON pt.id = a.payment_transaction_id
     LEFT JOIN inbound_callbacks ic ON ic.id = a.inbound_callback_id
     WHERE ($1::text IS NULL OR a.action = $1)
       AND ($2::text IS NULL OR p.code = $2)
       AND ($3::uuid IS NULL OR a.batch_id = $3)
       AND ($4::timestamptz IS NULL OR a.created_at >= $4)
       AND ($5::timestamptz IS NULL OR a.created_at < $5)
       AND ($6::timestamptz IS NULL OR (a.created_at, a.id) < ($6::timestamptz, $7::uuid))
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $8`,
    [
      params.action,
      params.platform,
      params.batch_id,
      params.from,
      params.to,
      params.cursor?.createdAt ?? null,
      params.cursor?.id ?? null,
      params.limit,
    ],
  );
}
