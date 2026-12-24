import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminEmail, verifyAdminPassword } from "@/lib/security/password";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/security/session";

export const dynamic = "force-dynamic";

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const attempts = new Map<string, { count: number; resetAt: number }>();

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") ?? "local";
  const now = Date.now();
  const current = attempts.get(ip);
  if (current && current.resetAt > now && current.count >= 8) {
    return NextResponse.json({ error: "too_many_attempts" }, { status: 429 });
  }

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const email = getAdminEmail();
  const ok = email === parsed.data.email && (await verifyAdminPassword(parsed.data.password));
  if (!ok) {
    const next = current && current.resetAt > now ? current : { count: 0, resetAt: now + 15 * 60_000 };
    next.count += 1;
    attempts.set(ip, next);
    return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, role: "Admin" });
  response.cookies.set(SESSION_COOKIE, createSessionToken(parsed.data.email), sessionCookieOptions());
  return response;
}
