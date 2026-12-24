import { hash, verify } from "@node-rs/argon2";
import { timingSafeEqualString } from "@/lib/security/signature";

export async function hashPassword(password: string): Promise<string> {
  return hash(password, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function verifyAdminPassword(password: string, storedHash: string | null): Promise<boolean> {
  if (storedHash) {
    return verifyPassword(password, storedHash);
  }
  const envHash = process.env.ADMIN_PASSWORD_HASH;
  if (envHash) {
    return verifyPassword(password, envHash);
  }
  const envPassword = process.env.ADMIN_PASSWORD;
  if (envPassword) {
    return timingSafeEqualString(password, envPassword);
  }
  return false;
}

export function expectedAdminEmail(): string {
  return (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
}
