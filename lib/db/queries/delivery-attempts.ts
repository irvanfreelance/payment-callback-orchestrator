import { clientQuery, query } from "@/lib/db/client";
import type { PoolClient } from "@neondatabase/serverless";

export type DeliveryAttemptRow = {
  id: string;
  delivery_job_id: string;
  attempt_no: number;
  trigger_source: string;
  request_url: string;
  request_headers: Record<string, unknown>;
  response_status: number | null;
  response_body: string | null;
  duration_ms: number | null;
  succeeded: boolean;
  error_class: string | null;
  error_message: string | null;
  created_at: string;
};

export async function insertDeliveryAttempt(
  client: PoolClient,
  input: {
    delivery_job_id: string;
    attempt_no: number;
    trigger_source: string;
    request_url: string;
    request_headers: unknown;
    response_status: number | null;
    response_body: string | null;
    duration_ms: number | null;
    succeeded: boolean;
    error_class: string | null;
    error_message: string | null;
  },
): Promise<void> {
  await clientQuery(
    client,
    `INSERT INTO delivery_attempts (
        delivery_job_id, attempt_no, trigger_source, request_url, request_headers, response_status,
        response_body, duration_ms, succeeded, error_class, error_message
     ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11)`,
    [
      input.delivery_job_id,
      input.attempt_no,
      input.trigger_source,
      input.request_url,
      JSON.stringify(input.request_headers ?? {}),
      input.response_status,
      input.response_body,
      input.duration_ms,
      input.succeeded,
      input.error_class,
      input.error_message,
    ],
  );
}

export async function listAttemptsForJob(jobId: string): Promise<DeliveryAttemptRow[]> {
  return query<DeliveryAttemptRow>(
    `SELECT id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers, response_status,
            response_body, duration_ms, succeeded, error_class, error_message, created_at
     FROM delivery_attempts
     WHERE delivery_job_id = $1
     ORDER BY attempt_no ASC`,
    [jobId],
  );
}

export async function listAttemptsForTransaction(transactionId: string): Promise<DeliveryAttemptRow[]> {
  return query<DeliveryAttemptRow>(
    `SELECT a.id, a.delivery_job_id, a.attempt_no, a.trigger_source, a.request_url, a.request_headers, a.response_status,
            a.response_body, a.duration_ms, a.succeeded, a.error_class, a.error_message, a.created_at
     FROM delivery_attempts a
     JOIN delivery_jobs dj ON dj.id = a.delivery_job_id
     WHERE dj.payment_transaction_id = $1
     ORDER BY a.created_at ASC`,
    [transactionId],
  );
}

export async function listDeliveryAttempts(limit = 100): Promise<DeliveryAttemptRow[]> {
  return query<DeliveryAttemptRow>(
    `SELECT id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers, response_status,
            response_body, duration_ms, succeeded, error_class, error_message, created_at
     FROM delivery_attempts
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit],
  );
}
