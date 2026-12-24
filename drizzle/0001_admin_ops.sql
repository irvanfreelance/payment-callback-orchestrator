-- Additional operational tables for Admin Panel (settings, notes, health).
-- Core schema remains in 0000_initial.sql as specified by erd.md.

BEGIN;

CREATE TABLE IF NOT EXISTS admin_account (
    id              SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    email           VARCHAR(255) NOT NULL,
    password_hash   VARCHAR(255),
    totp_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
    totp_secret_ref VARCHAR(255),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_admin_account_totp_ref CHECK (
        totp_secret_ref IS NULL OR totp_secret_ref ~ '^env://[A-Z][A-Z0-9_]*$'
    )
);

CREATE TABLE IF NOT EXISTS admin_notes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    note_key    VARCHAR(64) NOT NULL,
    title       VARCHAR(200) NOT NULL,
    content     JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by  VARCHAR(120),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_admin_notes_key UNIQUE (note_key),
    CONSTRAINT ck_admin_notes_content_object CHECK (jsonb_typeof(content) = 'object')
);

CREATE TABLE IF NOT EXISTS alert_settings (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel      VARCHAR(32) NOT NULL,
    is_enabled   BOOLEAN NOT NULL DEFAULT FALSE,
    secret_ref   VARCHAR(255),
    destination  VARCHAR(255),
    triggers     JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_alert_settings_channel UNIQUE (channel),
    CONSTRAINT ck_alert_settings_channel CHECK (channel IN ('telegram', 'whatsapp', 'email', 'slack')),
    CONSTRAINT ck_alert_settings_secret_ref CHECK (
        secret_ref IS NULL OR secret_ref ~ '^env://[A-Z][A-Z0-9_]*$'
    ),
    CONSTRAINT ck_alert_settings_triggers_object CHECK (jsonb_typeof(triggers) = 'object')
);

CREATE TABLE IF NOT EXISTS platform_health_checks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id     UUID NOT NULL REFERENCES platforms(id) ON DELETE RESTRICT,
    http_status     SMALLINT,
    duration_ms     INTEGER,
    succeeded       BOOLEAN NOT NULL,
    error_message   TEXT,
    checked_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_health_checks_platform
    ON platform_health_checks (platform_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS login_attempts (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email       VARCHAR(255),
    ip_address  INET,
    succeeded   BOOLEAN NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_created
    ON login_attempts (ip_address, created_at DESC);

DROP TRIGGER IF EXISTS trg_admin_notes_updated_at ON admin_notes;
CREATE TRIGGER trg_admin_notes_updated_at
    BEFORE UPDATE ON admin_notes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_alert_settings_updated_at ON alert_settings;
CREATE TRIGGER trg_alert_settings_updated_at
    BEFORE UPDATE ON alert_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_admin_account_updated_at ON admin_account;
CREATE TRIGGER trg_admin_account_updated_at
    BEFORE UPDATE ON admin_account
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
