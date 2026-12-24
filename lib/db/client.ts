import { neonConfig, Pool as NeonPool, type QueryResultRow } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";
import ws from "ws";

neonConfig.webSocketConstructor = ws;

export type PoolClient = {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<{ rows: T[]; rowCount: number | null }>;
  release: () => void;
};

type AppPool = {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<{ rows: T[]; rowCount: number | null }>;
  connect: () => Promise<PoolClient>;
};

let pool: AppPool | null = null;

function isNeonUrl(connectionString: string): boolean {
  return /neon\.tech|neon\.build|aws\.neon\.tech/i.test(connectionString);
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPool(): AppPool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL belum dikonfigurasi");
  }
  if (!pool) {
    pool = isNeonUrl(connectionString)
      ? (new NeonPool({ connectionString }) as unknown as AppPool)
      : (new PgPool({ connectionString }) as unknown as AppPool);
  }
  return pool;
}

export async function query<T extends QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Abaikan kegagalan rollback; error asli tetap dilempar.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function clientQuery<T extends QueryResultRow>(
  client: PoolClient,
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await client.query<T>(text, params);
  return result.rows;
}
