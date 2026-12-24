import { timingSafeEqual } from "node:crypto";
import { verify } from "@node-rs/argon2";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const hash = process.env.ADMIN_PASSWORD_HASH;
  if (hash) {
    try {
      return await verify(hash, password);
    } catch {
      return false;
    }
  }
  const plain = process.env.ADMIN_PASSWORD;
  if (!plain) return false;
  return safeEqual(password, plain);
}

export function getAdminEmail(): string | null {
  return process.env.ADMIN_EMAIL ?? null;
}
