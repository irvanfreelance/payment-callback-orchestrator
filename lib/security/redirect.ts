const FALLBACK_PATH = "/admin";

export function safeInternalPath(next: string | null | undefined, fallback = FALLBACK_PATH): string {
  if (!next) return fallback;
  const value = next.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://")) {
    return fallback;
  }
  try {
    const url = new URL(value, "https://orchestrator.local");
    if (url.origin !== "https://orchestrator.local" || !url.pathname.startsWith("/")) {
      return fallback;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
