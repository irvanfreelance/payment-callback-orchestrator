import { query, queryOne } from "@/lib/db/client";

export type VendorCredentialRow = {
  id: string;
  vendor_id: string;
  vendor_code: string;
  platform_id: string | null;
  environment: string;
  label: string;
  merchant_identifier: string | null;
  secret_ref: string;
  secret_fingerprint: string | null;
  is_active: boolean;
  is_default: boolean;
  valid_from: string;
  valid_until: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

const SELECT = `
  SELECT c.id, c.vendor_id, v.code AS vendor_code, c.platform_id, c.environment, c.label,
         c.merchant_identifier, c.secret_ref, c.secret_fingerprint, c.is_active, c.is_default,
         c.valid_from, c.valid_until, c.metadata, c.created_at, c.updated_at
  FROM vendor_credentials c
  JOIN payment_vendors v ON v.id = c.vendor_id
`;

export async function listVendorCredentials(): Promise<VendorCredentialRow[]> {
  return query<VendorCredentialRow>(`${SELECT} ORDER BY v.code, c.environment, c.label`);
}

export async function listActiveCredentialsByVendor(vendorId: string): Promise<VendorCredentialRow[]> {
  return query<VendorCredentialRow>(
    `${SELECT}
     WHERE c.vendor_id = $1
       AND c.is_active = TRUE
       AND c.valid_from <= now()
       AND (c.valid_until IS NULL OR c.valid_until > now())
     ORDER BY c.is_default DESC, c.environment DESC`,
    [vendorId],
  );
}

export async function getVendorCredentialById(id: string): Promise<VendorCredentialRow | null> {
  return queryOne<VendorCredentialRow>(`${SELECT} WHERE c.id = $1`, [id]);
}

export async function insertVendorCredential(input: {
  vendor_id: string;
  platform_id: string | null;
  environment: string;
  label: string;
  merchant_identifier: string | null;
  secret_ref: string;
  is_active: boolean;
  is_default: boolean;
}): Promise<VendorCredentialRow> {
  const inserted = await queryOne<{ id: string }>(
    `INSERT INTO vendor_credentials (
        vendor_id, platform_id, environment, label, merchant_identifier, secret_ref, is_active, is_default
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      input.vendor_id,
      input.platform_id,
      input.environment,
      input.label,
      input.merchant_identifier,
      input.secret_ref,
      input.is_active,
      input.is_default,
    ],
  );
  if (!inserted) throw new Error("insert_credential_failed");
  const row = await getVendorCredentialById(inserted.id);
  if (!row) throw new Error("insert_credential_failed");
  return row;
}

export async function updateVendorCredential(
  id: string,
  input: Partial<{
    environment: string;
    label: string;
    merchant_identifier: string | null;
    secret_ref: string;
    is_active: boolean;
    is_default: boolean;
  }>,
): Promise<VendorCredentialRow | null> {
  await query(
    `UPDATE vendor_credentials
     SET environment = COALESCE($2, environment),
         label = COALESCE($3, label),
         merchant_identifier = COALESCE($4, merchant_identifier),
         secret_ref = COALESCE($5, secret_ref),
         is_active = COALESCE($6, is_active),
         is_default = COALESCE($7, is_default)
     WHERE id = $1`,
    [
      id,
      input.environment ?? null,
      input.label ?? null,
      input.merchant_identifier ?? null,
      input.secret_ref ?? null,
      input.is_active ?? null,
      input.is_default ?? null,
    ],
  );
  return getVendorCredentialById(id);
}
