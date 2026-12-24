import { query } from "@/lib/db/client";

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

export async function listDeliveryAttempts(jobId: string | null, limit = 100): Promise<DeliveryAttemptRow[]> {
  return query<DeliveryAttemptRow>(
    `SELECT id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
            response_status, response_body, duration_ms, succeeded, error_class, error_message, created_at
     FROM delivery_attempts
     WHERE ($1::uuid IS NULL OR delivery_job_id = $1)
     ORDER BY created_at DESC
     LIMIT $2`,
    [jobId, limit],
  );
}

export async function listAttemptsForTransaction(transactionId: string): Promise<DeliveryAttemptRow[]> {
  return query<DeliveryAttemptRow>(
    `SELECT da.id, da.delivery_job_id, da.attempt_no, da.trigger_source, da.request_url, da.request_headers,
            da.response_status, da.response_body, da.duration_ms, da.succeeded, da.error_class,
            da.error_message, da.created_at
     FROM delivery_attempts da
     JOIN delivery_jobs dj ON dj.id = da.delivery_job_id
     WHERE dj.payment_transaction_id = $1
     ORDER BY da.created_at ASC`,
    [transactionId],
  );
}

export async function insertDeliveryAttempt(input: {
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
}): Promise<void> {
  await query(
    `INSERT INTO delivery_attempts (
        delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
        response_status, response_body, duration_ms, succeeded, error_class, error_message
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11)`,
    [
      input.delivery_job_id,
      input.attempt_no,
      input.trigger_source,
      input.request_url,
      JSON.stringify(input.request_headers),
      input.response_status,
      input.response_body,
      input.duration_ms,
      input.succeeded,
      input.error_class,
      input.error_message,
    ],
  );
}
