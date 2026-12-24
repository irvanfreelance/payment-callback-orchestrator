export const NORMALIZED_STATUSES = [
  "PENDING",
  "PAID",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
  "PARTIALLY_REFUNDED",
  "REFUNDED",
  "CHARGEBACK",
] as const;

export type NormalizedStatus = (typeof NORMALIZED_STATUSES)[number];

const ALLOWED: Record<NormalizedStatus, NormalizedStatus[]> = {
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
  return ALLOWED[current]?.includes(next) ?? false;
}

export function eventTypeForStatus(status: NormalizedStatus): string | null {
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
    default:
      return null;
  }
}

export function shouldDeliver(status: NormalizedStatus, notifyPending: boolean): boolean {
  if (status === "PENDING") return notifyPending;
  return true;
}

export function computeBackoffMs(attemptFailed: number, baseMs = 30_000, maxMs = 6 * 60 * 60 * 1000): number {
  const exp = Math.min(baseMs * 2 ** Math.max(attemptFailed - 1, 0), maxMs);
  const jitter = 0.8 + Math.random() * 0.4;
  return Math.round(exp * jitter);
}

export function isRetryableHttpStatus(status: number | null): boolean {
  if (status == null) return true;
  if (status >= 200 && status < 300) return false;
  return true;
}
