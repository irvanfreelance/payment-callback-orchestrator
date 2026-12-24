import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { expectedAdminEmail, verifyAdminPassword } from "@/lib/security/password";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/security/session";
import { clientIp, handleRouteError, jsonError } from "@/lib/http";
import { isDatabaseConfigured } from "@/lib/db/client";
import {
  countRecentFailedLogins,
  getAdminAccount,
  insertLoginAttempt,
} from "@/lib/db/queries/admin-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError("invalid_body", 400);

    const ip = clientIp(req.headers);
    if (isDatabaseConfigured() && ip) {
      try {
        const fails = await countRecentFailedLogins(ip, 15);
        if (fails >= 8) return jsonError("locked", 429);
      } catch {
        // schema may not be migrated yet
      }
    }

    const email = parsed.data.email.trim().toLowerCase();
    const expected = expectedAdminEmail();
    let storedHash: string | null = null;
    if (isDatabaseConfigured()) {
      try {
        const account = await getAdminAccount();
        storedHash = account?.password_hash ?? null;
      } catch {
        storedHash = null;
      }
    }

    const emailOk = expected.length > 0 && email === expected;
    const passwordOk = emailOk && (await verifyAdminPassword(parsed.data.password, storedHash));

    if (isDatabaseConfigured()) {
      try {
        await insertLoginAttempt({ email, ip, succeeded: passwordOk });
      } catch {
        // ignore if table missing
      }
    }

    if (!passwordOk) return jsonError("invalid_credentials", 401);

    const token = createSessionToken(email);
    const res = NextResponse.json({ ok: true, email, role: "admin" });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
