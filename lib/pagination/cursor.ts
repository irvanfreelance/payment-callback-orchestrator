export type TimeIdCursor = { createdAt: string; id: string };

export function encodeCursor(cursor: TimeIdCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeCursor(value: string | null | undefined): TimeIdCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as TimeIdCursor;
    if (!parsed?.createdAt || !parsed?.id) return null;
    if (Number.isNaN(Date.parse(parsed.createdAt))) return null;
    if (!/^[0-9a-f-]{36}$/i.test(parsed.id)) return null;
    return parsed;
  } catch {
    return null;
  }
}
