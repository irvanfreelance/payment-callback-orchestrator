import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { assertSameOrigin, requireAdmin } from "@/lib/security/session";

export function unauthorized() {
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

export function badRequest(error = "invalid_request") {
  return NextResponse.json({ error }, { status: 400 });
}

export function guardAdmin(request: NextRequest, mutate = false) {
  const auth = requireAdmin(request);
  if (!auth.ok) return { error: unauthorized() as NextResponse, actorId: "" };
  if (mutate && !assertSameOrigin(request)) {
    return { error: NextResponse.json({ error: "csrf" }, { status: 403 }), actorId: "" };
  }
  return { error: null, actorId: auth.actorId };
}

export function requireCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const left = Buffer.from(header);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
