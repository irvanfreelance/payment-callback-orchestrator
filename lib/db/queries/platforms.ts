import { query, queryOne } from "@/lib/db/client";

export type PlatformRow = {
  id: string;
  code: string;
  name: string;
  domain: string;
  webhook_url: string;
  webhook_secret_ref: string;
  previous_webhook_secret_ref: string | null;
  delivery_timeout_ms: number;
  max_delivery_attempts: number;
  notify_pending: boolean;
  is_active: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

const PLATFORM_COLUMNS = `id, code, name, domain, webhook_url, webhook_secret_ref, previous_webhook_secret_ref,
  delivery_timeout_ms, max_delivery_attempts, notify_pending, is_active, metadata, created_at, updated_at`;

export async function listPlatforms(): Promise<PlatformRow[]> {
  return query<PlatformRow>(
    `SELECT ${PLATFORM_COLUMNS} FROM platforms ORDER BY code ASC`,
  );
}

export async function getPlatformById(id: string): Promise<PlatformRow | null> {
  return queryOne<PlatformRow>(`SELECT ${PLATFORM_COLUMNS} FROM platforms WHERE id = $1`, [id]);
}

export async function getPlatformByCode(code: string): Promise<PlatformRow | null> {
  return queryOne<PlatformRow>(`SELECT ${PLATFORM_COLUMNS} FROM platforms WHERE code = $1`, [code]);
}

export async function updatePlatform(
  id: string,
  patch: {
    webhook_url?: string;
    notify_pending?: boolean;
    is_active?: boolean;
    delivery_timeout_ms?: number;
    max_delivery_attempts?: number;
    previous_webhook_secret_ref?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<PlatformRow | null> {
  return queryOne<PlatformRow>(
    `UPDATE platforms
     SET webhook_url = COALESCE($2, webhook_url),
         notify_pending = COALESCE($3, notify_pending),
         is_active = COALESCE($4, is_active),
         delivery_timeout_ms = COALESCE($5, delivery_timeout_ms),
         max_delivery_attempts = COALESCE($6, max_delivery_attempts),
         previous_webhook_secret_ref = COALESCE($7, previous_webhook_secret_ref),
         metadata = COALESCE($8::jsonb, metadata)
     WHERE id = $1
     RETURNING ${PLATFORM_COLUMNS}`,
    [
      id,
      patch.webhook_url ?? null,
      patch.notify_pending ?? null,
      patch.is_active ?? null,
      patch.delivery_timeout_ms ?? null,
      patch.max_delivery_attempts ?? null,
      patch.previous_webhook_secret_ref ?? null,
      patch.metadata ? JSON.stringify(patch.metadata) : null,
    ],
  );
}

export async function savePlatformHealth(
  id: string,
  health: Record<string, unknown>,
): Promise<void> {
  await query(
    `UPDATE platforms
     SET metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{health}', $2::jsonb, true)
     WHERE id = $1`,
    [id, JSON.stringify(health)],
  );
}
