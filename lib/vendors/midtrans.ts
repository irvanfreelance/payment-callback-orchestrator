import type { NormalizedStatus } from "@/lib/domain/status";
import { verifyMidtransSignature } from "@/lib/security/signature";
import type { NormalizedEvent, VendorAdapter } from "@/lib/vendors/types";

function asRecord(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object") return {};
  return payload as Record<string, unknown>;
}

function str(value: unknown): string {
  return value == null ? "" : String(value);
}

function parseMidtransTime(value: unknown): string | null {
  const raw = str(value).trim();
  if (!raw) return null;
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T") + "+07:00";
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function normalizeMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string | null,
): NormalizedStatus {
  const status = transactionStatus.toLowerCase();
  const fraud = (fraudStatus ?? "").toLowerCase();
  if (status === "capture") {
    if (fraud === "challenge") return "PENDING";
    if (fraud === "deny") return "FAILED";
    return "PAID";
  }
  switch (status) {
    case "settlement":
      return "PAID";
    case "pending":
    case "authorize":
      return "PENDING";
    case "deny":
    case "cancel":
    case "failure":
      return "FAILED";
    case "expire":
      return "EXPIRED";
    case "refund":
      return "REFUNDED";
    case "partial_refund":
      return "PARTIALLY_REFUNDED";
    case "chargeback":
    case "partial_chargeback":
      return "CHARGEBACK";
    default:
      return "PENDING";
  }
}

export const midtransAdapter: VendorAdapter = {
  vendorCode: "midtrans",
  resolveCredential(req, credentials) {
    const merchantId = str(asRecord(req.payload).merchant_id);
    const active = credentials.filter((c) => c.is_active);
    if (merchantId) {
      const matched = active.find((c) => c.merchant_identifier === merchantId);
      if (matched) return matched;
    }
    return active.find((c) => c.is_default) ?? active[0] ?? null;
  },
  verifySignature(req, _credential, secret) {
    const payload = asRecord(req.payload);
    return verifyMidtransSignature({
      orderId: str(payload.order_id),
      statusCode: str(payload.status_code),
      grossAmount: str(payload.gross_amount),
      serverKey: secret,
      signatureKey: str(payload.signature_key),
    });
  },
  extractOrderId(payload) {
    const orderId = str(asRecord(payload).order_id).trim();
    return orderId || null;
  },
  buildIdempotencyKey(payload) {
    const p = asRecord(payload);
    const fraud = str(p.fraud_status) || "-";
    return `midtrans:${str(p.transaction_id)}:${str(p.transaction_status)}:${str(p.status_code)}:${fraud}`;
  },
  normalize(payload) {
    const p = asRecord(payload);
    const va = Array.isArray(p.va_numbers) ? (p.va_numbers[0] as Record<string, unknown> | undefined) : undefined;
    const fraud = p.fraud_status == null ? null : str(p.fraud_status);
    const vendorStatus = str(p.transaction_status);
    const normalizedStatus = normalizeMidtransStatus(vendorStatus, fraud);
    const event: NormalizedEvent = {
      orderId: str(p.order_id),
      vendorTransactionId: str(p.transaction_id) || null,
      vendorStatus,
      vendorStatusCode: str(p.status_code) || undefined,
      normalizedStatus,
      fraudStatus: fraud,
      amount: str(p.gross_amount) || "0.00",
      currency: str(p.currency) || "IDR",
      paymentMethod: str(p.payment_type) || undefined,
      paymentChannel: str(p.acquirer) || str(va?.bank) || str(p.bank) || undefined,
      paidAt:
        normalizedStatus === "PAID"
          ? parseMidtransTime(p.settlement_time) ?? parseMidtransTime(p.transaction_time)
          : null,
      expiresAt: parseMidtransTime(p.expiry_time),
    };
    return event;
  },
};

export function getAdapter(adapterKey: string): VendorAdapter | null {
  if (adapterKey === "midtrans") return midtransAdapter;
  return null;
}
