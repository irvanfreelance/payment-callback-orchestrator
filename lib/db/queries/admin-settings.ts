import { query, queryOne } from "@/lib/db/client";

export type AdminNoteRow = {
  id: string;
  slug: string;
  title: string;
  content: Record<string, unknown>;
  updated_at: string;
};

export type AlertSettingRow = {
  id: string;
  channel: string;
  is_enabled: boolean;
  destination_ref: string | null;
  trigger_dlq: boolean;
  trigger_invalid_signature: boolean;
  trigger_unrouted: boolean;
  updated_at: string;
};

export async function getAdminNote(slug: string): Promise<AdminNoteRow | null> {
  return queryOne<AdminNoteRow>(
    `SELECT id, slug, title, content, updated_at FROM admin_notes WHERE slug = $1`,
    [slug],
  );
}

export async function upsertAdminNote(slug: string, title: string, content: unknown): Promise<AdminNoteRow> {
  const row = await queryOne<AdminNoteRow>(
    `INSERT INTO admin_notes (slug, title, content)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content
     RETURNING id, slug, title, content, updated_at`,
    [slug, title, JSON.stringify(content ?? {})],
  );
  if (!row) throw new Error("gagal_menyimpan_catatan");
  return row;
}

export async function listAlertSettings(): Promise<AlertSettingRow[]> {
  return query<AlertSettingRow>(
    `SELECT id, channel, is_enabled, destination_ref, trigger_dlq, trigger_invalid_signature, trigger_unrouted, updated_at
     FROM alert_settings
     ORDER BY channel`,
  );
}

export async function updateAlertSetting(
  channel: string,
  patch: {
    is_enabled?: boolean;
    trigger_dlq?: boolean;
    trigger_invalid_signature?: boolean;
    trigger_unrouted?: boolean;
  },
): Promise<AlertSettingRow | null> {
  return queryOne<AlertSettingRow>(
    `UPDATE alert_settings
     SET is_enabled = COALESCE($2, is_enabled),
         trigger_dlq = COALESCE($3, trigger_dlq),
         trigger_invalid_signature = COALESCE($4, trigger_invalid_signature),
         trigger_unrouted = COALESCE($5, trigger_unrouted)
     WHERE channel = $1
     RETURNING id, channel, is_enabled, destination_ref, trigger_dlq, trigger_invalid_signature, trigger_unrouted, updated_at`,
    [
      channel,
      patch.is_enabled ?? null,
      patch.trigger_dlq ?? null,
      patch.trigger_invalid_signature ?? null,
      patch.trigger_unrouted ?? null,
    ],
  );
}
