import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError } from "@/lib/db/client";

export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export function handleRouteError(err: unknown) {
  if (err instanceof DatabaseNotConfiguredError) {
    return NextResponse.json(
      { error: "database_not_configured", message: "DATABASE_URL belum dikonfigurasi." },
      { status: 503 },
    );
  }
  console.error(err);
  return NextResponse.json({ error: "internal_error" }, { status: 500 });
}

export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return headers.get("x-real-ip");
}

export function maskHeaders(headers: Record<string, unknown>): Record<string, unknown> {
  const sensitive = ["authorization", "cookie", "x-api-key", "x-callback-token"];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = sensitive.includes(key.toLowerCase()) ? "***" : value;
  }
  return out;
}

export function maskPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return payload;
  const clone = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
  for (const key of ["email", "phone", "customer_email", "customer_phone"]) {
    if (typeof clone[key] === "string") {
      clone[key] = "***";
    }
  }
  if (clone.signature_key) clone.signature_key = "***";
  return clone;
}
