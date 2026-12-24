import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";
import ws from "ws";

neonConfig.webSocketConstructor = ws;

export type ScriptPool = {
  connect: () => Promise<{
    query: (text: string, params?: unknown[]) => Promise<{ rowCount: number | null; rows: unknown[] }>;
    release: () => void;
  }>;
  end: () => Promise<void>;
};

export function createScriptPool(connectionString: string): ScriptPool {
  const isNeon = /neon\.tech|neon\.build|aws\.neon\.tech/i.test(connectionString);
  if (isNeon) {
    return new NeonPool({ connectionString }) as unknown as ScriptPool;
  }
  return new PgPool({ connectionString }) as unknown as ScriptPool;
}
