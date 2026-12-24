-- Tabel operasional Admin Panel yang belum ada di ERD inti:
-- catatan SOP Tiptap dan konfigurasi kanal alert.

BEGIN;

CREATE TABLE IF NOT EXISTS admin_notes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            VARCHAR(64)  NOT NULL,
    title           VARCHAR(160) NOT NULL,
    content         JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_admin_notes_slug UNIQUE (slug),
    CONSTRAINT ck_admin_notes_content_object CHECK (jsonb_typeof(content) = 'object')
);

CREATE TRIGGER trg_admin_notes_updated_at
    BEFORE UPDATE ON admin_notes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS alert_settings (
    id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel                       VARCHAR(20)  NOT NULL,
    is_enabled                    BOOLEAN      NOT NULL DEFAULT FALSE,
    destination_ref               VARCHAR(255),
    trigger_dlq                   BOOLEAN      NOT NULL DEFAULT TRUE,
    trigger_invalid_signature     BOOLEAN      NOT NULL DEFAULT TRUE,
    trigger_unrouted              BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at                    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_alert_settings_channel UNIQUE (channel),
    CONSTRAINT ck_alert_settings_channel CHECK (channel IN ('whatsapp', 'telegram', 'email')),
    CONSTRAINT ck_alert_settings_destination CHECK (
        destination_ref IS NULL OR destination_ref ~ '^env://[A-Z][A-Z0-9_]*$'
    )
);

CREATE TRIGGER trg_alert_settings_updated_at
    BEFORE UPDATE ON alert_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
