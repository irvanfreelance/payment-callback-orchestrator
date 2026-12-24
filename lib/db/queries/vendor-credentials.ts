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
};

export async function listVendorCredentials(): Promise<VendorCredentialRow[]> {
  return query<VendorCredentialRow>(
    `SELECT c.id, c.vendor_id, v.code AS vendor_code, c.platform_id, c.environment, c.label,
            c.merchant_identifier, c.secret_ref, c.secret_fingerprint, c.is_active, c.is_default,
            c.valid_from, c.valid_until, c.metadata
     FROM vendor_credentials c
     JOIN payment_vendors v ON v.id = c.vendor_id
     ORDER BY v.code, c.environment, c.label`,
  );
}

export async function listActiveCredentialsForVendor(vendorId: string): Promise<VendorCredentialRow[]> {
  return query<VendorCredentialRow>(
    `SELECT c.id, c.vendor_id, v.code AS vendor_code, c.platform_id, c.environment, c.label,
            c.merchant_identifier, c.secret_ref, c.secret_fingerprint, c.is_active, c.is_default,
            c.valid_from, c.valid_until, c.metadata
     FROM vendor_credentials c
     JOIN payment_vendors v ON v.id = c.vendor_id
     WHERE c.vendor_id = $1
       AND c.is_active = TRUE
       AND c.valid_from <= now()
       AND (c.valid_until IS NULL OR c.valid_until > now())
     ORDER BY c.is_default DESC, c.environment DESC`,
    [vendorId],
  );
}

export async function getVendorCredentialById(id: string): Promise<VendorCredentialRow | null> {
  return queryOne<VendorCredentialRow>(
    `SELECT c.id, c.vendor_id, v.code AS vendor_code, c.platform_id, c.environment, c.label,
            c.merchant_identifier, c.secret_ref, c.secret_fingerprint, c.is_active, c.is_default,
            c.valid_from, c.valid_until, c.metadata
     FROM vendor_credentials c
     JOIN payment_vendors v ON v.id = c.vendor_id
     WHERE c.id = $1`,
    [id],
  );
}
