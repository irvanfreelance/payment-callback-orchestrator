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

const COLS = `id, code, name, domain, webhook_url, webhook_secret_ref, previous_webhook_secret_ref,
  delivery_timeout_ms, max_delivery_attempts, notify_pending, is_active, metadata, created_at, updated_at`;

export async function listPlatforms(): Promise<PlatformRow[]> {
  return query<PlatformRow>(`SELECT ${COLS} FROM platforms ORDER BY code ASC`);
}

export async function getPlatformById(id: string): Promise<PlatformRow | null> {
  return queryOne<PlatformRow>(`SELECT ${COLS} FROM platforms WHERE id = $1`, [id]);
}

export async function getPlatformByCode(code: string): Promise<PlatformRow | null> {
  return queryOne<PlatformRow>(`SELECT ${COLS} FROM platforms WHERE code = $1`, [code]);
}

export async function insertPlatform(input: {
  code: string;
  name: string;
  domain: string;
  webhook_url: string;
  webhook_secret_ref: string;
  notify_pending?: boolean;
}): Promise<PlatformRow> {
  const row = await queryOne<PlatformRow>(
    `INSERT INTO platforms (code, name, domain, webhook_url, webhook_secret_ref, notify_pending)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLS}`,
    [
      input.code,
      input.name,
      input.domain,
      input.webhook_url,
      input.webhook_secret_ref,
      input.notify_pending ?? false,
    ],
  );
  if (!row) throw new Error("insert_platform_failed");
  return row;
}

export async function updatePlatform(
  id: string,
  input: Partial<{
    name: string;
    domain: string;
    webhook_url: string;
    webhook_secret_ref: string;
    previous_webhook_secret_ref: string | null;
    delivery_timeout_ms: number;
    max_delivery_attempts: number;
    notify_pending: boolean;
    is_active: boolean;
  }>,
): Promise<PlatformRow | null> {
  return queryOne<PlatformRow>(
    `UPDATE platforms
     SET name = COALESCE($2, name),
         domain = COALESCE($3, domain),
         webhook_url = COALESCE($4, webhook_url),
         webhook_secret_ref = COALESCE($5, webhook_secret_ref),
         previous_webhook_secret_ref = COALESCE($6, previous_webhook_secret_ref),
         delivery_timeout_ms = COALESCE($7, delivery_timeout_ms),
         max_delivery_attempts = COALESCE($8, max_delivery_attempts),
         notify_pending = COALESCE($9, notify_pending),
         is_active = COALESCE($10, is_active)
     WHERE id = $1
     RETURNING ${COLS}`,
    [
      id,
      input.name ?? null,
      input.domain ?? null,
      input.webhook_url ?? null,
      input.webhook_secret_ref ?? null,
      input.previous_webhook_secret_ref ?? null,
      input.delivery_timeout_ms ?? null,
      input.max_delivery_attempts ?? null,
      input.notify_pending ?? null,
      input.is_active ?? null,
    ],
  );
}

export async function insertHealthCheck(input: {
  platform_id: string;
  http_status: number | null;
  duration_ms: number | null;
  succeeded: boolean;
  error_message: string | null;
}): Promise<void> {
  await query(
    `INSERT INTO platform_health_checks (platform_id, http_status, duration_ms, succeeded, error_message)
     VALUES ($1, $2, $3, $4, $5)`,
    [input.platform_id, input.http_status, input.duration_ms, input.succeeded, input.error_message],
  );
}

export type HealthRow = {
  platform_id: string;
  code: string;
  name: string;
  domain: string;
  webhook_url: string;
  last_http_status: number | null;
  last_duration_ms: number | null;
  last_succeeded: boolean | null;
  last_checked_at: string | null;
  last_error: string | null;
};

export async function listPlatformHealth(): Promise<HealthRow[]> {
  return query<HealthRow>(
    `SELECT p.id AS platform_id, p.code, p.name, p.domain, p.webhook_url,
            h.http_status AS last_http_status, h.duration_ms AS last_duration_ms,
            h.succeeded AS last_succeeded, h.checked_at AS last_checked_at, h.error_message AS last_error
     FROM platforms p
     LEFT JOIN LATERAL (
       SELECT http_status, duration_ms, succeeded, checked_at, error_message
       FROM platform_health_checks
       WHERE platform_id = p.id
       ORDER BY checked_at DESC
       LIMIT 1
     ) h ON TRUE
     ORDER BY p.code`,
  );
}
