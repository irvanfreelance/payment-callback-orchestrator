export function parseLimit(value: string | null, fallback = 25, max = 100): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(Math.floor(parsed), max);
}

export function sanitizeIp(value: string | null | undefined): string | null {
  if (!value) return null;
  const candidate = value.trim();
  if (!candidate) return null;
  const ipv4 = candidate.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/);
  if (ipv4) {
    const parts = ipv4[1].split(".").map(Number);
    if (parts.every((part) => part >= 0 && part <= 255)) return ipv4[1];
    return null;
  }
  if (candidate.includes(":") && /^[0-9a-fA-F:]+$/.test(candidate)) return candidate;
  return null;
}
