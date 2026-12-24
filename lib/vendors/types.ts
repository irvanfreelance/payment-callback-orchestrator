import type { NormalizedStatus } from "@/lib/domain/status";

export type VendorCredentialRecord = {
  id: string;
  vendor_id: string;
  platform_id: string | null;
  environment: string;
  label: string;
  merchant_identifier: string | null;
  secret_ref: string;
  is_active: boolean;
  is_default: boolean;
};

export type NormalizedEvent = {
  orderId: string;
  vendorTransactionId: string | null;
  vendorStatus: string;
  vendorStatusCode?: string;
  normalizedStatus: NormalizedStatus;
  fraudStatus?: string | null;
  amount: string;
  currency: string;
  paymentMethod?: string;
  paymentChannel?: string;
  paidAt?: string | null;
  expiresAt?: string | null;
};

export type InboundRequest = {
  headers: Record<string, string>;
  payload: Record<string, unknown>;
  rawBody: string;
  contentType: string;
};

export interface VendorAdapter {
  vendorCode: string;
  resolveCredential(
    req: InboundRequest,
    credentials: VendorCredentialRecord[],
  ): VendorCredentialRecord | null;
  verifySignature(req: InboundRequest, credential: VendorCredentialRecord, secret: string): boolean;
  extractOrderId(payload: unknown): string | null;
  buildIdempotencyKey(payload: unknown): string;
  normalize(payload: unknown): NormalizedEvent;
}
