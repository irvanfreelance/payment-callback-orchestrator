import { query, queryOne } from "@/lib/db/client";
import type { TimeIdCursor } from "@/lib/pagination/cursor";

export type PaymentTransactionRow = {
  id: string;
  vendor_id: string;
  vendor_code: string;
  vendor_credential_id: string;
  platform_id: string | null;
  platform_code: string | null;
  order_id: string;
  vendor_transaction_id: string | null;
  normalized_status: string;
  previous_status: string | null;
  vendor_status: string;
  vendor_status_code: string | null;
  fraud_status: string | null;
  payment_method: string | null;
  payment_channel: string | null;
  gross_amount: string;
  refunded_amount: string;
  currency: string;
  paid_at: string | null;
  expires_at: string | null;
  last_inbound_callback_id: string | null;
  status_version: number;
  callback_count: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  delivery_status: string | null;
};

const SELECT = `
  SELECT pt.id, pt.vendor_id, v.code AS vendor_code, pt.vendor_credential_id, pt.platform_id,
         p.code AS platform_code, pt.order_id, pt.vendor_transaction_id, pt.normalized_status,
         pt.previous_status, pt.vendor_status, pt.vendor_status_code, pt.fraud_status,
         pt.payment_method, pt.payment_channel, pt.gross_amount::text AS gross_amount,
         pt.refunded_amount::text AS refunded_amount, pt.currency, pt.paid_at, pt.expires_at,
         pt.last_inbound_callback_id, pt.status_version, pt.callback_count, pt.metadata,
         pt.created_at, pt.updated_at,
         (
           SELECT dj.status FROM delivery_jobs dj
           WHERE dj.payment_transaction_id = pt.id
           ORDER BY dj.created_at DESC LIMIT 1
         ) AS delivery_status
  FROM payment_transactions pt
  JOIN payment_vendors v ON v.id = pt.vendor_id
  LEFT JOIN platforms p ON p.id = pt.platform_id
`;

export async function getPaymentTransactionById(id: string): Promise<PaymentTransactionRow | null> {
  return queryOne<PaymentTransactionRow>(`${SELECT} WHERE pt.id = $1`, [id]);
}

export async function getPaymentTransactionByOrder(
  credentialId: string,
  orderId: string,
): Promise<PaymentTransactionRow | null> {
  return queryOne<PaymentTransactionRow>(
    `${SELECT} WHERE pt.vendor_credential_id = $1 AND pt.order_id = $2`,
    [credentialId, orderId],
  );
}

export async function getPaymentTransactionByOrderAndPlatform(
  platformCode: string,
  orderId: string,
): Promise<PaymentTransactionRow | null> {
  return queryOne<PaymentTransactionRow>(
    `${SELECT} WHERE p.code = $1 AND pt.order_id = $2`,
    [platformCode, orderId],
  );
}

export async function listPaymentTransactions(params: {
  platform: string | null;
  vendor: string | null;
  status: string | null;
  delivery_status: string | null;
  q: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  cursor: TimeIdCursor | null;
}): Promise<PaymentTransactionRow[]> {
  return query<PaymentTransactionRow>(
    `${SELECT}
     WHERE ($1::text IS NULL OR p.code = $1)
       AND ($2::text IS NULL OR v.code = $2)
       AND ($3::text IS NULL OR pt.normalized_status = $3)
       AND ($4::text IS NULL OR EXISTS (
            SELECT 1 FROM delivery_jobs dj
            WHERE dj.payment_transaction_id = pt.id AND dj.status = $4
       ))
       AND ($5::text IS NULL OR pt.order_id = $5 OR pt.order_id LIKE $5 || '%')
       AND ($6::timestamptz IS NULL OR pt.created_at >= $6)
       AND ($7::timestamptz IS NULL OR pt.created_at < $7)
       AND ($8::timestamptz IS NULL OR (pt.created_at, pt.id) < ($8::timestamptz, $9::uuid))
     ORDER BY pt.created_at DESC, pt.id DESC
     LIMIT $10`,
    [
      params.platform,
      params.vendor,
      params.status,
      params.delivery_status,
      params.q,
      params.from,
      params.to,
      params.cursor?.createdAt ?? null,
      params.cursor?.id ?? null,
      params.limit,
    ],
  );
}

export async function upsertPaymentTransaction(input: {
  vendor_id: string;
  vendor_credential_id: string;
  platform_id: string | null;
  order_id: string;
  vendor_transaction_id: string | null;
  normalized_status: string;
  previous_status: string | null;
  vendor_status: string;
  vendor_status_code: string | null;
  fraud_status: string | null;
  payment_method: string | null;
  payment_channel: string | null;
  gross_amount: string;
  currency: string;
  paid_at: string | null;
  expires_at: string | null;
  last_inbound_callback_id: string;
}): Promise<PaymentTransactionRow> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO payment_transactions (
        vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
        normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
        payment_method, payment_channel, gross_amount, currency, paid_at, expires_at,
        last_inbound_callback_id, status_version, callback_count
     ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::numeric, $14, $15, $16, $17, 1, 1
     )
     ON CONFLICT (vendor_credential_id, order_id) DO UPDATE SET
        platform_id = COALESCE(payment_transactions.platform_id, EXCLUDED.platform_id),
        vendor_transaction_id = COALESCE(EXCLUDED.vendor_transaction_id, payment_transactions.vendor_transaction_id),
        previous_status = CASE
          WHEN payment_transactions.normalized_status IS DISTINCT FROM EXCLUDED.normalized_status
          THEN payment_transactions.normalized_status
          ELSE payment_transactions.previous_status
        END,
        normalized_status = EXCLUDED.normalized_status,
        vendor_status = EXCLUDED.vendor_status,
        vendor_status_code = EXCLUDED.vendor_status_code,
        fraud_status = EXCLUDED.fraud_status,
        payment_method = COALESCE(EXCLUDED.payment_method, payment_transactions.payment_method),
        payment_channel = COALESCE(EXCLUDED.payment_channel, payment_transactions.payment_channel),
        gross_amount = EXCLUDED.gross_amount,
        currency = EXCLUDED.currency,
        paid_at = COALESCE(EXCLUDED.paid_at, payment_transactions.paid_at),
        expires_at = COALESCE(EXCLUDED.expires_at, payment_transactions.expires_at),
        last_inbound_callback_id = EXCLUDED.last_inbound_callback_id,
        status_version = payment_transactions.status_version + CASE
          WHEN payment_transactions.normalized_status IS DISTINCT FROM EXCLUDED.normalized_status THEN 1 ELSE 0 END,
        callback_count = payment_transactions.callback_count + 1
     RETURNING id`,
    [
      input.vendor_id,
      input.vendor_credential_id,
      input.platform_id,
      input.order_id,
      input.vendor_transaction_id,
      input.normalized_status,
      input.previous_status,
      input.vendor_status,
      input.vendor_status_code,
      input.fraud_status,
      input.payment_method,
      input.payment_channel,
      input.gross_amount,
      input.currency,
      input.paid_at,
      input.expires_at,
      input.last_inbound_callback_id,
    ],
  );
  if (!row) throw new Error("upsert_transaction_failed");
  const full = await getPaymentTransactionById(row.id);
  if (!full) throw new Error("upsert_transaction_failed");
  return full;
}

export async function assignTransactionPlatform(id: string, platformId: string): Promise<void> {
  await query(`UPDATE payment_transactions SET platform_id = $2 WHERE id = $1`, [id, platformId]);
}

export async function listStalePendingTransactions(limit = 50): Promise<Array<{ id: string; order_id: string }>> {
  return query<{ id: string; order_id: string }>(
    `SELECT id, order_id
     FROM payment_transactions
     WHERE normalized_status = 'PENDING'
       AND updated_at < now() - interval '30 minutes'
     ORDER BY updated_at ASC
     LIMIT $1`,
    [limit],
  );
}

export async function incrementCallbackCount(id: string, callbackId: string): Promise<void> {
  await query(
    `UPDATE payment_transactions
     SET callback_count = callback_count + 1, last_inbound_callback_id = $2
     WHERE id = $1`,
    [id, callbackId],
  );
}
