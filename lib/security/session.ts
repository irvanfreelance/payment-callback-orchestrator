import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "pco_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export type AdminSession = {
  email: string;
  role: "Admin";
  exp: number;
};

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET ?? process.env.ADMIN_SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET belum dikonfigurasi");
  }
  return secret;
}

function encode(payload: AdminSession): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", sessionSecret()).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function decode(token: string): AdminSession | null {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = createHmac("sha256", sessionSecret()).update(body).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AdminSession;
    if (!payload.email || payload.role !== "Admin" || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createSessionToken(email: string): string {
  return encode({
    email,
    role: "Admin",
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  });
}

export function readSessionFromToken(token: string | undefined | null): AdminSession | null {
  if (!token) return null;
  try {
    return decode(token);
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  return readSessionFromToken(store.get(SESSION_COOKIE)?.value);
}

export function getAdminSessionFromRequest(request: NextRequest): AdminSession | null {
  return readSessionFromToken(request.cookies.get(SESSION_COOKIE)?.value);
}

export async function requireAdminSession(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    throw new Error("unauthorized");
  }
  return session;
}

export function requireAdmin(request: NextRequest): { ok: true; actorId: string } | { ok: false } {
  const session = getAdminSessionFromRequest(request);
  if (!session) return { ok: false };
  return { ok: true, actorId: session.email };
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

export function assertSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
