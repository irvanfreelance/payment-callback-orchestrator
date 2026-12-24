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
     ORDER BY is_active DESC, name ASC`,
  );
}

export async function getPaymentVendorByCode(code: string): Promise<PaymentVendorRow | null> {
  return queryOne<PaymentVendorRow>(
    `SELECT id, code, name, adapter_key, is_active, config, created_at, updated_at
     FROM payment_vendors
     WHERE code = $1`,
    [code],
  );
}

export async function getPaymentVendorById(id: string): Promise<PaymentVendorRow | null> {
  return queryOne<PaymentVendorRow>(
    `SELECT id, code, name, adapter_key, is_active, config, created_at, updated_at
     FROM payment_vendors
     WHERE id = $1`,
    [id],
  );
}

export async function updatePaymentVendor(
  id: string,
  patch: { name?: string; is_active?: boolean },
): Promise<PaymentVendorRow | null> {
  return queryOne<PaymentVendorRow>(
    `UPDATE payment_vendors
     SET name = COALESCE($2, name),
         is_active = COALESCE($3, is_active)
     WHERE id = $1
     RETURNING id, code, name, adapter_key, is_active, config, created_at, updated_at`,
    [id, patch.name ?? null, patch.is_active ?? null],
  );
}
