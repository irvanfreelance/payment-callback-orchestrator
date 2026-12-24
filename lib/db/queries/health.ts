import { queryOne } from "@/lib/db/client";

export async function pingDatabase(): Promise<boolean> {
  const row = await queryOne<{ ok: number }>("SELECT $1::int AS ok", [1]);
  return row?.ok === 1;
}
