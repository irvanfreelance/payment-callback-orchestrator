import { query, queryOne } from "@/lib/db/client";
import type { TimeIdCursor } from "@/lib/pagination/cursor";
import type { PoolClient } from "@neondatabase/serverless";

export type DeliveryJobRow = {
  id: string;
  event_id: string;
  payment_transaction_id: string;
  inbound_callback_id: string;
  platform_id: string;
  platform_code: string;
  order_id: string;
  event_type: string;
  normalized_status: string;
  payload: Record<string, unknown>;
  target_url: string;
  status: string;
  priority: number;
  attempt_count: number;
  max_attempts: number;
  next_retry_at: string;
  last_http_status: number | null;
  last_error: string | null;
  completion_method: string | null;
  delivered_at: string | null;
  dead_lettered_at: string | null;
  created_at: string;
  updated_at: string;
};

const SELECT = `
  SELECT dj.id, dj.event_id, dj.payment_transaction_id, dj.inbound_callback_id, dj.platform_id,
         p.code AS platform_code, pt.order_id, dj.event_type, dj.normalized_status, dj.payload,
         dj.target_url, dj.status, dj.priority, dj.attempt_count, dj.max_attempts, dj.next_retry_at,
         dj.last_http_status, dj.last_error, dj.completion_method, dj.delivered_at, dj.dead_lettered_at,
         dj.created_at, dj.updated_at
  FROM delivery_jobs dj
  JOIN payment_transactions pt ON pt.id = dj.payment_transaction_id
  JOIN platforms p ON p.id = dj.platform_id
`;

export async function listDeliveryJobs(params: {
  status: string | null;
  statuses: string[] | null;
  platform: string | null;
  q: string | null;
  from: string | null;
  to: string | null;
  retryCenter: boolean;
  limit: number;
  cursor: TimeIdCursor | null;
}): Promise<DeliveryJobRow[]> {
  return query<DeliveryJobRow>(
    `${SELECT}
     WHERE ($1::text IS NULL OR dj.status = $1)
       AND ($2::text[] IS NULL OR dj.status = ANY($2))
       AND ($3::text IS NULL OR p.code = $3)
       AND ($4::text IS NULL OR pt.order_id = $4 OR pt.order_id LIKE $4 || '%')
       AND ($5::timestamptz IS NULL OR dj.created_at >= $5)
       AND ($6::timestamptz IS NULL OR dj.created_at < $6)
       AND ($7::boolean IS NOT TRUE OR dj.status IN ('retrying', 'dead')
            OR (dj.status = 'pending' AND dj.created_at < now() - interval '2 minutes'))
       AND ($8::timestamptz IS NULL OR (dj.created_at, dj.id) < ($8::timestamptz, $9::uuid))
     ORDER BY dj.created_at DESC, dj.id DESC
     LIMIT $10`,
    [
      params.status,
      params.statuses,
      params.platform,
      params.q,
      params.from,
      params.to,
      params.retryCenter,
      params.cursor?.createdAt ?? null,
      params.cursor?.id ?? null,
      params.limit,
    ],
  );
}

export async function getDeliveryJobById(id: string): Promise<DeliveryJobRow | null> {
  return queryOne<DeliveryJobRow>(`${SELECT} WHERE dj.id = $1`, [id]);
}

export async function insertDeliveryJob(input: {
  event_id: string;
  payment_transaction_id: string;
  inbound_callback_id: string;
  platform_id: string;
  event_type: string;
  normalized_status: string;
  payload: Record<string, unknown>;
  target_url: string;
  max_attempts: number;
}): Promise<{ id: string } | null> {
  return queryOne<{ id: string }>(
    `INSERT INTO delivery_jobs (
        event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type,
        normalized_status, payload, target_url, status, max_attempts, next_retry_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 'pending', $9, now())
     ON CONFLICT (inbound_callback_id) DO NOTHING
     RETURNING id`,
    [
      input.event_id,
      input.payment_transaction_id,
      input.inbound_callback_id,
      input.platform_id,
      input.event_type,
      input.normalized_status,
      JSON.stringify(input.payload),
      input.target_url,
      input.max_attempts,
    ],
  );
}

export async function claimDueJobs(
  client: PoolClient,
  batchSize: number,
  workerId: string,
): Promise<DeliveryJobRow[]> {
  const result = await client.query(
    `WITH picked AS (
        SELECT id FROM delivery_jobs
        WHERE status IN ('pending', 'retrying') AND next_retry_at <= now()
        ORDER BY next_retry_at, priority
        LIMIT $1
        FOR UPDATE SKIP LOCKED
     )
     UPDATE delivery_jobs dj
     SET status = 'processing', locked_at = now(), locked_by = $2
     FROM picked
     WHERE dj.id = picked.id
     RETURNING dj.id`,
    [batchSize, workerId],
  );
  const ids = result.rows.map((row: { id: string }) => row.id);
  if (ids.length === 0) return [];
  const listed = await client.query(`${SELECT} WHERE dj.id = ANY($1::uuid[])`, [ids]);
  return listed.rows as DeliveryJobRow[];
}

export async function markJobDelivered(
  id: string,
  httpStatus: number,
  completionMethod: string,
): Promise<void> {
  await query(
    `UPDATE delivery_jobs
     SET status = 'delivered',
         last_http_status = $2,
         last_error = NULL,
         completion_method = $3,
         delivered_at = now(),
         locked_at = NULL,
         locked_by = NULL,
         attempt_count = attempt_count + 1
     WHERE id = $1`,
    [id, httpStatus, completionMethod],
  );
}

export async function markJobRetryOrDead(input: {
  id: string;
  attemptCount: number;
  maxAttempts: number;
  httpStatus: number | null;
  error: string;
  nextRetryAt: string;
}): Promise<"retrying" | "dead"> {
  const dead = input.attemptCount >= input.maxAttempts;
  await query(
    `UPDATE delivery_jobs
     SET status = $2,
         attempt_count = $3,
         last_http_status = $4,
         last_error = $5,
         next_retry_at = $6,
         dead_lettered_at = CASE WHEN $2 = 'dead' THEN now() ELSE dead_lettered_at END,
         locked_at = NULL,
         locked_by = NULL
     WHERE id = $1`,
    [
      input.id,
      dead ? "dead" : "retrying",
      input.attemptCount,
      input.httpStatus,
      input.error,
      input.nextRetryAt,
    ],
  );
  return dead ? "dead" : "retrying";
}

export async function requeueDeliveryJob(id: string, resetAttempts: boolean): Promise<boolean> {
  const row = await queryOne<{ id: string }>(
    `UPDATE delivery_jobs
     SET status = 'pending',
         next_retry_at = now(),
         locked_at = NULL,
         locked_by = NULL,
         dead_lettered_at = NULL,
         attempt_count = CASE WHEN $2 THEN 0 ELSE attempt_count END
     WHERE id = $1 AND status IN ('retrying', 'dead', 'pending', 'cancelled')
     RETURNING id`,
    [id, resetAttempts],
  );
  return Boolean(row);
}

export async function markJobFallback(id: string): Promise<boolean> {
  const row = await queryOne<{ id: string }>(
    `UPDATE delivery_jobs
     SET status = 'delivered',
         completion_method = 'manual_fallback',
         delivered_at = now(),
         locked_at = NULL,
         locked_by = NULL
     WHERE id = $1 AND status <> 'delivered'
     RETURNING id`,
    [id],
  );
  return Boolean(row);
}

export async function reapStaleJobs(): Promise<number> {
  const rows = await query<{ id: string }>(
    `UPDATE delivery_jobs
     SET status = 'retrying', locked_at = NULL, locked_by = NULL, next_retry_at = now()
     WHERE status = 'processing' AND locked_at < now() - interval '5 minutes'
     RETURNING id`,
  );
  return rows.length;
}

export async function countJobsByStatus(status: string): Promise<number> {
  const row = await queryOne<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM delivery_jobs WHERE status = $1`,
    [status],
  );
  return Number(row?.count ?? 0);
}

export async function listJobsForTransaction(transactionId: string): Promise<DeliveryJobRow[]> {
  return query<DeliveryJobRow>(`${SELECT} WHERE dj.payment_transaction_id = $1 ORDER BY dj.created_at`, [
    transactionId,
  ]);
}
