import { createHmac } from "node:crypto";

export function signOutboundPayload(secret: string, timestamp: string, rawBody: string): string {
  const digest = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `v1=${digest}`;
}

export function computeBackoffMs(attempt: number, baseMs = 30_000, maxMs = 6 * 60 * 60 * 1000): number {
  const exp = Math.min(baseMs * 2 ** Math.max(0, attempt - 1), maxMs);
  const jitter = 0.8 + Math.random() * 0.4;
  return Math.round(exp * jitter);
}
