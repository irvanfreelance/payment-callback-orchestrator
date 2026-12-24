import { query, queryOne } from "@/lib/db/client";

export type AdminAccountRow = {
  id: number;
  email: string;
  password_hash: string | null;
  totp_enabled: boolean;
  totp_secret_ref: string | null;
  updated_at: string;
};

export type AdminNoteRow = {
  id: string;
  note_key: string;
  title: string;
  content: Record<string, unknown>;
  updated_by: string | null;
  updated_at: string;
};

export type AlertSettingRow = {
  id: string;
  channel: string;
  is_enabled: boolean;
  secret_ref: string | null;
  destination: string | null;
  triggers: Record<string, unknown>;
  metadata: Record<string, unknown>;
  updated_at: string;
};

export async function getAdminAccount(): Promise<AdminAccountRow | null> {
  return queryOne<AdminAccountRow>(
    `SELECT id, email, password_hash, totp_enabled, totp_secret_ref, updated_at FROM admin_account WHERE id = 1`,
  );
}

export async function upsertAdminPassword(email: string, passwordHash: string): Promise<void> {
  await query(
    `INSERT INTO admin_account (id, email, password_hash)
     VALUES (1, $1, $2)
     ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash`,
    [email, passwordHash],
  );
}

export async function setTotpEnabled(enabled: boolean, secretRef: string | null): Promise<void> {
  await query(
    `INSERT INTO admin_account (id, email, totp_enabled, totp_secret_ref)
     VALUES (1, $1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET totp_enabled = EXCLUDED.totp_enabled, totp_secret_ref = EXCLUDED.totp_secret_ref`,
    [process.env.ADMIN_EMAIL ?? "admin@localhost", enabled, secretRef],
  );
}

export async function getAdminNote(noteKey: string): Promise<AdminNoteRow | null> {
  return queryOne<AdminNoteRow>(
    `SELECT id, note_key, title, content, updated_by, updated_at FROM admin_notes WHERE note_key = $1`,
    [noteKey],
  );
}

export async function upsertAdminNote(input: {
  note_key: string;
  title: string;
  content: Record<string, unknown>;
  updated_by: string;
}): Promise<AdminNoteRow> {
  const row = await queryOne<AdminNoteRow>(
    `INSERT INTO admin_notes (note_key, title, content, updated_by)
     VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (note_key) DO UPDATE
       SET title = EXCLUDED.title, content = EXCLUDED.content, updated_by = EXCLUDED.updated_by
     RETURNING id, note_key, title, content, updated_by, updated_at`,
    [input.note_key, input.title, JSON.stringify(input.content), input.updated_by],
  );
  if (!row) throw new Error("upsert_note_failed");
  return row;
}

export async function listAlertSettings(): Promise<AlertSettingRow[]> {
  return query<AlertSettingRow>(
    `SELECT id, channel, is_enabled, secret_ref, destination, triggers, metadata, updated_at
     FROM alert_settings
     ORDER BY channel`,
  );
}

export async function upsertAlertSetting(input: {
  channel: string;
  is_enabled: boolean;
  secret_ref: string | null;
  destination: string | null;
  triggers: Record<string, unknown>;
}): Promise<AlertSettingRow> {
  const row = await queryOne<AlertSettingRow>(
    `INSERT INTO alert_settings (channel, is_enabled, secret_ref, destination, triggers)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (channel) DO UPDATE
       SET is_enabled = EXCLUDED.is_enabled,
           secret_ref = EXCLUDED.secret_ref,
           destination = EXCLUDED.destination,
           triggers = EXCLUDED.triggers
     RETURNING id, channel, is_enabled, secret_ref, destination, triggers, metadata, updated_at`,
    [input.channel, input.is_enabled, input.secret_ref, input.destination, JSON.stringify(input.triggers)],
  );
  if (!row) throw new Error("upsert_alert_failed");
  return row;
}

export async function insertLoginAttempt(input: {
  email: string | null;
  ip: string | null;
  succeeded: boolean;
}): Promise<void> {
  await query(
    `INSERT INTO login_attempts (email, ip_address, succeeded) VALUES ($1, $2::inet, $3)`,
    [input.email, input.ip, input.succeeded],
  );
}

export async function countRecentFailedLogins(ip: string, minutes: number): Promise<number> {
  const row = await queryOne<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM login_attempts
     WHERE ip_address = $1::inet AND succeeded = FALSE AND created_at > now() - ($2 || ' minutes')::interval`,
    [ip, String(minutes)],
  );
  return Number(row?.count ?? 0);
}
