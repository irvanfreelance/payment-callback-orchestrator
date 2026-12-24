import { query, queryOne } from "@/lib/db/client";

export type PaymentVendorRow = {
  id: string;
  code: string;
  name: string;
  adapter_key: string;
  is_active: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export async function listPaymentVendors(): Promise<PaymentVendorRow[]> {
  return query<PaymentVendorRow>(
    `SELECT id, code, name, adapter_key, is_active, config, created_at, updated_at
     FROM payment_vendors
     ORDER BY code ASC`,
  );
}

export async function getPaymentVendorById(id: string): Promise<PaymentVendorRow | null> {
  return queryOne<PaymentVendorRow>(
    `SELECT id, code, name, adapter_key, is_active, config, created_at, updated_at
     FROM payment_vendors WHERE id = $1`,
    [id],
  );
}

export async function getPaymentVendorByCode(code: string): Promise<PaymentVendorRow | null> {
  return queryOne<PaymentVendorRow>(
    `SELECT id, code, name, adapter_key, is_active, config, created_at, updated_at
     FROM payment_vendors WHERE code = $1`,
    [code],
  );
}

export async function insertPaymentVendor(input: {
  code: string;
  name: string;
  adapter_key: string;
  is_active: boolean;
  config: Record<string, unknown>;
}): Promise<PaymentVendorRow> {
  const row = await queryOne<PaymentVendorRow>(
    `INSERT INTO payment_vendors (code, name, adapter_key, is_active, config)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING id, code, name, adapter_key, is_active, config, created_at, updated_at`,
    [input.code, input.name, input.adapter_key, input.is_active, JSON.stringify(input.config)],
  );
  if (!row) throw new Error("insert_vendor_failed");
  return row;
}

export async function updatePaymentVendor(
  id: string,
  input: Partial<{ name: string; adapter_key: string; is_active: boolean; config: Record<string, unknown> }>,
): Promise<PaymentVendorRow | null> {
  return queryOne<PaymentVendorRow>(
    `UPDATE payment_vendors
     SET name = COALESCE($2, name),
         adapter_key = COALESCE($3, adapter_key),
         is_active = COALESCE($4, is_active),
         config = COALESCE($5::jsonb, config)
     WHERE id = $1
     RETURNING id, code, name, adapter_key, is_active, config, created_at, updated_at`,
    [
      id,
      input.name ?? null,
      input.adapter_key ?? null,
      input.is_active ?? null,
      input.config ? JSON.stringify(input.config) : null,
    ],
  );
}
