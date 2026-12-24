import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "pco_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export type AdminSession = {
  email: string;
  role: "admin";
  iat: number;
  exp: number;
};

function sessionSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    ""
  );
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(email: string): string {
  const secret = sessionSecret();
  if (!secret) {
    throw new Error("session_secret_missing");
  }
  const now = Math.floor(Date.now() / 1000);
  const session: AdminSession = {
    email,
    role: "admin",
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(token: string | undefined | null): AdminSession | null {
  if (!token) return null;
  const secret = sessionSecret();
  if (!secret) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AdminSession;
    if (session.role !== "admin" || !session.email) return null;
    if (session.exp < Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export async function getSessionFromCookies(): Promise<AdminSession | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export function getSessionFromRequest(req: NextRequest): AdminSession | null {
  return verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
}

export async function requireAdmin(req?: NextRequest): Promise<
  | { ok: true; actorId: string; session: AdminSession }
  | { ok: false }
> {
  const session = req ? getSessionFromRequest(req) : await getSessionFromCookies();
  if (!session) return { ok: false };
  return { ok: true, actorId: session.email, session };
}

export function assertSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
