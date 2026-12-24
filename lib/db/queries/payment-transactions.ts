import { clientQuery, query, queryOne } from "@/lib/db/client";
import type { PoolClient } from "@/lib/db/client";

export type PaymentTransactionRow = {
  id: string;
  vendor_id: string;
  vendor_code: string;
  vendor_credential_id: string;
  platform_id: string | null;
  platform_code: string | null;
  platform_domain: string | null;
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
  last_inbound_callback_id: string | null;
  status_version: number;
  callback_count: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  delivery_status: string | null;
};

export async function getTransactionByCredentialOrder(
  client: PoolClient,
  credentialId: string,
  orderId: string,
): Promise<PaymentTransactionRow | null> {
  const rows = await clientQuery<PaymentTransactionRow>(
    client,
    `SELECT pt.id, pt.vendor_id, v.code AS vendor_code, pt.vendor_credential_id, pt.platform_id,
            p.code AS platform_code, p.domain AS platform_domain, pt.order_id, pt.vendor_transaction_id,
            pt.normalized_status, pt.previous_status, pt.vendor_status, pt.vendor_status_code, pt.fraud_status,
            pt.payment_method, pt.payment_channel, pt.gross_amount::text, pt.currency, pt.paid_at, pt.expires_at,
            pt.last_inbound_callback_id, pt.status_version, pt.callback_count, pt.metadata, pt.created_at, pt.updated_at,
            NULL::text AS delivery_status
     FROM payment_transactions pt
     JOIN payment_vendors v ON v.id = pt.vendor_id
     LEFT JOIN platforms p ON p.id = pt.platform_id
     WHERE pt.vendor_credential_id = $1 AND pt.order_id = $2
     FOR UPDATE OF pt`,
    [credentialId, orderId],
  );
  return rows[0] ?? null;
}

export async function upsertPaymentTransaction(
  client: PoolClient,
  input: {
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
  },
): Promise<PaymentTransactionRow> {
  const rows = await clientQuery<PaymentTransactionRow>(
    client,
    `INSERT INTO payment_transactions (
        vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id, normalized_status, previous_status,
        vendor_status, vendor_status_code, fraud_status, payment_method, payment_channel, gross_amount, currency,
        paid_at, expires_at, last_inbound_callback_id, callback_count
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,1)
     ON CONFLICT (vendor_credential_id, order_id) DO UPDATE SET
        platform_id = COALESCE(payment_transactions.platform_id, EXCLUDED.platform_id),
        vendor_transaction_id = COALESCE(EXCLUDED.vendor_transaction_id, payment_transactions.vendor_transaction_id),
        previous_status = payment_transactions.normalized_status,
        normalized_status = EXCLUDED.normalized_status,
        vendor_status = EXCLUDED.vendor_status,
        vendor_status_code = EXCLUDED.vendor_status_code,
        fraud_status = EXCLUDED.fraud_status,
        payment_method = COALESCE(EXCLUDED.payment_method, payment_transactions.payment_method),
        payment_channel = COALESCE(EXCLUDED.payment_channel, payment_transactions.payment_channel),
        gross_amount = EXCLUDED.gross_amount,
        paid_at = COALESCE(EXCLUDED.paid_at, payment_transactions.paid_at),
        expires_at = COALESCE(EXCLUDED.expires_at, payment_transactions.expires_at),
        last_inbound_callback_id = EXCLUDED.last_inbound_callback_id,
        status_version = payment_transactions.status_version + 1,
        callback_count = payment_transactions.callback_count + 1
     RETURNING id, vendor_id, '' AS vendor_code, vendor_credential_id, platform_id, NULL AS platform_code, NULL AS platform_domain,
               order_id, vendor_transaction_id, normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
               payment_method, payment_channel, gross_amount::text, currency, paid_at, expires_at, last_inbound_callback_id,
               status_version, callback_count, metadata, created_at, updated_at, NULL::text AS delivery_status`,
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
  return rows[0];
}

export async function bumpCallbackCount(client: PoolClient, id: string, callbackId: string): Promise<void> {
  await clientQuery(
    client,
    `UPDATE payment_transactions
     SET callback_count = callback_count + 1, last_inbound_callback_id = $2
     WHERE id = $1`,
    [id, callbackId],
  );
}

export async function assignTransactionPlatform(
  client: PoolClient,
  id: string,
  platformId: string,
): Promise<void> {
  await clientQuery(client, `UPDATE payment_transactions SET platform_id = $2 WHERE id = $1`, [id, platformId]);
}

export async function listPaymentTransactions(params: {
  orderId: string | null;
  platformCode: string | null;
  status: string | null;
  limit: number;
  cursorCreatedAt: string | null;
  cursorId: string | null;
}): Promise<PaymentTransactionRow[]> {
  return query<PaymentTransactionRow>(
    `SELECT pt.id, pt.vendor_id, v.code AS vendor_code, pt.vendor_credential_id, pt.platform_id,
            p.code AS platform_code, p.domain AS platform_domain, pt.order_id, pt.vendor_transaction_id,
            pt.normalized_status, pt.previous_status, pt.vendor_status, pt.vendor_status_code, pt.fraud_status,
            pt.payment_method, pt.payment_channel, pt.gross_amount::text, pt.currency, pt.paid_at, pt.expires_at,
            pt.last_inbound_callback_id, pt.status_version, pt.callback_count, pt.metadata, pt.created_at, pt.updated_at,
            dj.status AS delivery_status
     FROM payment_transactions pt
     JOIN payment_vendors v ON v.id = pt.vendor_id
     LEFT JOIN platforms p ON p.id = pt.platform_id
     LEFT JOIN LATERAL (
        SELECT status FROM delivery_jobs WHERE payment_transaction_id = pt.id ORDER BY created_at DESC LIMIT 1
     ) dj ON TRUE
     WHERE ($1::text IS NULL OR pt.order_id ILIKE $1 || '%')
       AND ($2::text IS NULL OR p.code = $2)
       AND ($3::text IS NULL OR pt.normalized_status = $3)
       AND ($4::timestamptz IS NULL OR (pt.created_at, pt.id) < ($4::timestamptz, $5::uuid))
     ORDER BY pt.created_at DESC, pt.id DESC
     LIMIT $6`,
    [params.orderId, params.platformCode, params.status, params.cursorCreatedAt, params.cursorId, params.limit],
  );
}

export async function getPaymentTransactionById(
  id: string,
  client?: PoolClient,
): Promise<PaymentTransactionRow | null> {
  const sql = `SELECT pt.id, pt.vendor_id, v.code AS vendor_code, pt.vendor_credential_id, pt.platform_id,
            p.code AS platform_code, p.domain AS platform_domain, pt.order_id, pt.vendor_transaction_id,
            pt.normalized_status, pt.previous_status, pt.vendor_status, pt.vendor_status_code, pt.fraud_status,
            pt.payment_method, pt.payment_channel, pt.gross_amount::text, pt.currency, pt.paid_at, pt.expires_at,
            pt.last_inbound_callback_id, pt.status_version, pt.callback_count, pt.metadata, pt.created_at, pt.updated_at,
            dj.status AS delivery_status
     FROM payment_transactions pt
     JOIN payment_vendors v ON v.id = pt.vendor_id
     LEFT JOIN platforms p ON p.id = pt.platform_id
     LEFT JOIN LATERAL (
        SELECT status FROM delivery_jobs WHERE payment_transaction_id = pt.id ORDER BY created_at DESC LIMIT 1
     ) dj ON TRUE
     WHERE pt.id = $1`;
  if (client) {
    const rows = await clientQuery<PaymentTransactionRow>(client, sql, [id]);
    return rows[0] ?? null;
  }
  return queryOne<PaymentTransactionRow>(sql, [id]);
}

export async function listTransactionsForExport(limit = 1000): Promise<PaymentTransactionRow[]> {
  return listPaymentTransactions({
    orderId: null,
    platformCode: null,
    status: null,
    limit,
    cursorCreatedAt: null,
    cursorId: null,
  });
}
