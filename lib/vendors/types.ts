export type NormalizedStatus =
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED"
  | "PARTIALLY_REFUNDED"
  | "REFUNDED"
  | "CHARGEBACK";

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

export type VendorCredentialCandidate = {
  id: string;
  environment: string;
  merchant_identifier: string | null;
  secret_ref: string;
  is_default: boolean;
};

export type VendorAdapter = {
  vendorCode: string;
  extractOrderId(payload: unknown): string | null;
  buildIdempotencyKey(payload: unknown): string;
  normalize(payload: unknown): NormalizedEvent;
  verifySignature(payload: unknown, serverKey: string): boolean;
};
