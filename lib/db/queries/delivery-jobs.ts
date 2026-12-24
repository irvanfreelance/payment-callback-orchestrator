import { clientQuery, query, queryOne } from "@/lib/db/client";
import type { PoolClient } from "@/lib/db/client";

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
};

const JOB_SELECT = `dj.id, dj.event_id, dj.payment_transaction_id, dj.inbound_callback_id, dj.platform_id,
  p.code AS platform_code, pt.order_id, dj.event_type, dj.normalized_status, dj.payload, dj.target_url, dj.status,
  dj.priority, dj.attempt_count, dj.max_attempts, dj.next_retry_at, dj.last_http_status, dj.last_error,
  dj.completion_method, dj.delivered_at, dj.dead_lettered_at, dj.created_at`;

export async function insertDeliveryJob(
  client: PoolClient,
  input: {
    payment_transaction_id: string;
    inbound_callback_id: string;
    platform_id: string;
    event_type: string;
    normalized_status: string;
    payload: unknown;
    target_url: string;
    max_attempts: number;
  },
): Promise<{ id: string; event_id: string } | null> {
  const rows = await clientQuery<{ id: string; event_id: string }>(
    client,
    `INSERT INTO delivery_jobs (
        payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status, payload, target_url, max_attempts
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)
     ON CONFLICT (inbound_callback_id) DO NOTHING
     RETURNING id, event_id`,
    [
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
  return rows[0] ?? null;
}

export async function listDeliveryJobs(params: {
  statuses: string[] | null;
  platformCode: string | null;
  orderId: string | null;
  limit: number;
  cursorCreatedAt: string | null;
  cursorId: string | null;
}): Promise<DeliveryJobRow[]> {
  return query<DeliveryJobRow>(
    `SELECT ${JOB_SELECT}
     FROM delivery_jobs dj
     JOIN payment_transactions pt ON pt.id = dj.payment_transaction_id
     JOIN platforms p ON p.id = dj.platform_id
     WHERE ($1::text[] IS NULL OR dj.status = ANY($1))
       AND ($2::text IS NULL OR p.code = $2)
       AND ($3::text IS NULL OR pt.order_id ILIKE $3 || '%')
       AND ($4::timestamptz IS NULL OR (dj.created_at, dj.id) < ($4::timestamptz, $5::uuid))
     ORDER BY dj.created_at DESC, dj.id DESC
     LIMIT $6`,
    [params.statuses, params.platformCode, params.orderId, params.cursorCreatedAt, params.cursorId, params.limit],
  );
}

export async function getDeliveryJobById(id: string): Promise<DeliveryJobRow | null> {
  return queryOne<DeliveryJobRow>(
    `SELECT ${JOB_SELECT}
     FROM delivery_jobs dj
     JOIN payment_transactions pt ON pt.id = dj.payment_transaction_id
     JOIN platforms p ON p.id = dj.platform_id
     WHERE dj.id = $1`,
    [id],
  );
}

export async function listJobsForTransaction(transactionId: string): Promise<DeliveryJobRow[]> {
  return query<DeliveryJobRow>(
    `SELECT ${JOB_SELECT}
     FROM delivery_jobs dj
     JOIN payment_transactions pt ON pt.id = dj.payment_transaction_id
     JOIN platforms p ON p.id = dj.platform_id
     WHERE dj.payment_transaction_id = $1
     ORDER BY dj.created_at ASC`,
    [transactionId],
  );
}

export async function claimDueJobs(client: PoolClient, batchSize: number, workerId: string): Promise<DeliveryJobRow[]> {
  return clientQuery<DeliveryJobRow>(
    client,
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
     RETURNING dj.id, dj.event_id, dj.payment_transaction_id, dj.inbound_callback_id, dj.platform_id,
               '' AS platform_code, '' AS order_id, dj.event_type, dj.normalized_status, dj.payload, dj.target_url, dj.status,
               dj.priority, dj.attempt_count, dj.max_attempts, dj.next_retry_at, dj.last_http_status, dj.last_error,
               dj.completion_method, dj.delivered_at, dj.dead_lettered_at, dj.created_at`,
    [batchSize, workerId],
  );
}

export async function reapStuckJobs(): Promise<number> {
  const rows = await query<{ id: string }>(
    `UPDATE delivery_jobs
     SET status = 'retrying', locked_at = NULL, locked_by = NULL, next_retry_at = now()
     WHERE status = 'processing' AND locked_at < now() - interval '5 minutes'
     RETURNING id`,
  );
  return rows.length;
}

export async function markJobDelivered(
  client: PoolClient,
  id: string,
  httpStatus: number,
  completionMethod: string,
): Promise<void> {
  await clientQuery(
    client,
    `UPDATE delivery_jobs
     SET status = 'delivered', last_http_status = $2, last_error = NULL, completion_method = $3,
         delivered_at = now(), locked_at = NULL, locked_by = NULL, attempt_count = attempt_count + 1
     WHERE id = $1`,
    [id, httpStatus, completionMethod],
  );
}

export async function markJobRetryOrDead(
  client: PoolClient,
  id: string,
  input: {
    attemptCount: number;
    maxAttempts: number;
    httpStatus: number | null;
    error: string;
    nextRetryAt: Date;
  },
): Promise<"retrying" | "dead"> {
  const dead = input.attemptCount >= input.maxAttempts;
  await clientQuery(
    client,
    `UPDATE delivery_jobs
     SET status = $2::varchar,
         attempt_count = $3,
         last_http_status = $4,
         last_error = $5,
         next_retry_at = $6,
         dead_lettered_at = CASE WHEN $2::varchar = 'dead' THEN now() ELSE dead_lettered_at END,
         locked_at = NULL,
         locked_by = NULL
     WHERE id = $1`,
    [
      id,
      dead ? "dead" : "retrying",
      input.attemptCount,
      input.httpStatus,
      input.error,
      input.nextRetryAt.toISOString(),
    ],
  );
  return dead ? "dead" : "retrying";
}

export async function requeueJob(client: PoolClient, id: string): Promise<boolean> {
  const rows = await clientQuery<{ id: string }>(
    client,
    `UPDATE delivery_jobs
     SET status = 'pending', next_retry_at = now(), locked_at = NULL, locked_by = NULL, dead_lettered_at = NULL
     WHERE id = $1 AND status IN ('retrying', 'dead', 'pending')
     RETURNING id`,
    [id],
  );
  return rows.length > 0;
}

export async function markJobFallback(client: PoolClient, id: string): Promise<boolean> {
  const rows = await clientQuery<{ id: string }>(
    client,
    `UPDATE delivery_jobs
     SET status = 'delivered', completion_method = 'manual_fallback', delivered_at = now(),
         locked_at = NULL, locked_by = NULL
     WHERE id = $1 AND status IN ('retrying', 'dead', 'pending', 'processing')
     RETURNING id`,
    [id],
  );
  return rows.length > 0;
}

export async function listRetryCenterJobs(): Promise<DeliveryJobRow[]> {
  return listDeliveryJobs({
    statuses: ["retrying", "dead", "pending"],
    platformCode: null,
    orderId: null,
    limit: 100,
    cursorCreatedAt: null,
    cursorId: null,
  });
}
