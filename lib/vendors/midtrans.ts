import { createHash, timingSafeEqual } from "node:crypto";
import type { NormalizedEvent, NormalizedStatus, VendorAdapter } from "@/lib/vendors/types";

type MidtransPayload = {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_id?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
  currency?: string;
  settlement_time?: string;
  transaction_time?: string;
  expiry_time?: string;
  acquirer?: string;
  bank?: string;
  va_numbers?: Array<{ bank?: string }>;
  permata_va_number?: string;
};

function asPayload(payload: unknown): MidtransPayload {
  if (!payload || typeof payload !== "object") return {};
  return payload as MidtransPayload;
}

export function verifyMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
  signatureKey: string;
}): boolean {
  const expected = createHash("sha512")
    .update(input.orderId + input.statusCode + input.grossAmount + input.serverKey)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(input.signatureKey ?? "", "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function normalizeMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string | null,
): NormalizedStatus {
  switch (transactionStatus) {
    case "capture":
      if (fraudStatus === "challenge") return "PENDING";
      if (fraudStatus === "deny") return "FAILED";
      return "PAID";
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

const ALLOWED_TRANSITIONS: Record<NormalizedStatus, NormalizedStatus[]> = {
  PENDING: ["PAID", "FAILED", "EXPIRED", "CANCELLED"],
  PAID: ["REFUNDED", "PARTIALLY_REFUNDED", "CHARGEBACK"],
  PARTIALLY_REFUNDED: ["PARTIALLY_REFUNDED", "REFUNDED", "CHARGEBACK"],
  FAILED: [],
  EXPIRED: [],
  CANCELLED: [],
  REFUNDED: [],
  CHARGEBACK: [],
};

export function canTransition(current: NormalizedStatus, next: NormalizedStatus): boolean {
  if (current === next) return true;
  return ALLOWED_TRANSITIONS[current]?.includes(next) ?? false;
}

export function eventTypeForStatus(status: NormalizedStatus): string {
  switch (status) {
    case "PAID":
      return "payment.paid";
    case "PENDING":
      return "payment.pending";
    case "FAILED":
    case "CANCELLED":
      return "payment.failed";
    case "EXPIRED":
      return "payment.expired";
    case "REFUNDED":
      return "payment.refunded";
    case "PARTIALLY_REFUNDED":
      return "payment.partially_refunded";
    case "CHARGEBACK":
      return "payment.chargeback";
  }
}

export function shouldNotify(status: NormalizedStatus, notifyPending: boolean): boolean {
  if (status === "PENDING") return notifyPending;
  return true;
}

function parseMidtransTime(value?: string | null): string | null {
  if (!value) return null;
  const iso = value.includes("T") ? value : value.replace(" ", "T") + "+07:00";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const midtransAdapter: VendorAdapter = {
  vendorCode: "midtrans",
  extractOrderId(payload) {
    return asPayload(payload).order_id ?? null;
  },
  buildIdempotencyKey(payload) {
    const p = asPayload(payload);
    return `midtrans:${p.transaction_id ?? "-"}:${p.transaction_status ?? "-"}:${p.status_code ?? "-"}:${p.fraud_status ?? "-"}`;
  },
  verifySignature(payload, serverKey) {
    const p = asPayload(payload);
    if (!p.order_id || !p.status_code || !p.gross_amount || !p.signature_key) return false;
    return verifyMidtransSignature({
      orderId: p.order_id,
      statusCode: p.status_code,
      grossAmount: p.gross_amount,
      serverKey,
      signatureKey: p.signature_key,
    });
  },
  normalize(payload) {
    const p = asPayload(payload);
    const status = normalizeMidtransStatus(p.transaction_status ?? "", p.fraud_status);
    const channel = p.acquirer ?? p.bank ?? p.va_numbers?.[0]?.bank ?? (p.permata_va_number ? "permata" : undefined);
    const event: NormalizedEvent = {
      orderId: p.order_id ?? "",
      vendorTransactionId: p.transaction_id ?? null,
      vendorStatus: p.transaction_status ?? "",
      vendorStatusCode: p.status_code,
      normalizedStatus: status,
      fraudStatus: p.fraud_status ?? null,
      amount: p.gross_amount ?? "0.00",
      currency: p.currency ?? "IDR",
      paymentMethod: p.payment_type,
      paymentChannel: channel,
      paidAt: status === "PAID" ? parseMidtransTime(p.settlement_time ?? p.transaction_time) : null,
      expiresAt: parseMidtransTime(p.expiry_time),
    };
    return event;
  },
};
