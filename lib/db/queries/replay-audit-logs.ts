import { clientQuery, query } from "@/lib/db/client";
import type { PoolClient } from "@neondatabase/serverless";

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
  created_at: string;
};

export async function insertAuditLog(
  client: PoolClient | null,
  input: {
    batch_id?: string | null;
    action: string;
    actor_type: string;
    actor_id: string;
    reason: string;
    delivery_job_id?: string | null;
    inbound_callback_id?: string | null;
    payment_transaction_id?: string | null;
    platform_id?: string | null;
    previous_state?: unknown;
    new_state?: unknown;
    request_id?: string | null;
    ip_address?: string | null;
  },
): Promise<{ id: string }> {
  const sql = `INSERT INTO replay_audit_logs (
      batch_id, action, actor_type, actor_id, reason, delivery_job_id, inbound_callback_id,
      payment_transaction_id, platform_id, previous_state, new_state, request_id, ip_address
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13::inet)
    RETURNING id`;
  const params = [
    input.batch_id ?? null,
    input.action,
    input.actor_type,
    input.actor_id,
    input.reason,
    input.delivery_job_id ?? null,
    input.inbound_callback_id ?? null,
    input.payment_transaction_id ?? null,
    input.platform_id ?? null,
    JSON.stringify(input.previous_state ?? {}),
    JSON.stringify(input.new_state ?? {}),
    input.request_id ?? null,
    input.ip_address ?? null,
  ];
  const rows = client
    ? await clientQuery<{ id: string }>(client, sql, params)
    : await query<{ id: string }>(sql, params);
  return rows[0];
}

export async function listAuditLogs(params: {
  action: string | null;
  limit: number;
  cursorCreatedAt: string | null;
  cursorId: string | null;
}): Promise<ReplayAuditLogRow[]> {
  return query<ReplayAuditLogRow>(
    `SELECT l.id, l.batch_id, l.action, l.actor_type, l.actor_id, l.reason, l.delivery_job_id, l.inbound_callback_id,
            l.payment_transaction_id, l.platform_id, p.code AS platform_code,
            COALESCE(pt.order_id, ic.order_id) AS order_id,
            l.previous_state, l.new_state, l.request_id, l.created_at
     FROM replay_audit_logs l
     LEFT JOIN platforms p ON p.id = l.platform_id
     LEFT JOIN payment_transactions pt ON pt.id = l.payment_transaction_id
     LEFT JOIN inbound_callbacks ic ON ic.id = l.inbound_callback_id
     WHERE ($1::text IS NULL OR l.action = $1)
       AND ($2::timestamptz IS NULL OR (l.created_at, l.id) < ($2::timestamptz, $3::uuid))
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT $4`,
    [params.action, params.cursorCreatedAt, params.cursorId, params.limit],
  );
}

export async function listAuditLogsForExport(limit = 1000): Promise<ReplayAuditLogRow[]> {
  return listAuditLogs({ action: null, limit, cursorCreatedAt: null, cursorId: null });
}
