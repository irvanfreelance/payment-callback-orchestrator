-- =====================================================================
-- Payment Gateway Callback Orchestrator - Schema
-- Target: PostgreSQL 16+
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- digest(), gen_random_uuid() (built-in sejak PG 13)

-- ---------------------------------------------------------------------
-- Trigger function: set_updated_at
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 1. payment_vendors
-- ---------------------------------------------------------------------
CREATE TABLE payment_vendors (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(32)  NOT NULL,
    name            VARCHAR(120) NOT NULL,
    adapter_key     VARCHAR(64)  NOT NULL,
    is_active       BOOLEAN      NOT NULL DEFAULT FALSE,
    config          JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_payment_vendors_code UNIQUE (code),
    CONSTRAINT ck_payment_vendors_code CHECK (code ~ '^[a-z][a-z0-9_]{1,31}$'),
    CONSTRAINT ck_payment_vendors_config_object CHECK (jsonb_typeof(config) = 'object')
);

COMMENT ON TABLE payment_vendors IS 'Master vendor payment gateway. Vendor baru cukup ditambah sebagai baris + adapter.';

CREATE TRIGGER trg_payment_vendors_updated_at
    BEFORE UPDATE ON payment_vendors
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 2. platforms
-- ---------------------------------------------------------------------
CREATE TABLE platforms (
    id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                          VARCHAR(8)   NOT NULL,
    name                          VARCHAR(120) NOT NULL,
    domain                        VARCHAR(255) NOT NULL,
    webhook_url                   VARCHAR(500) NOT NULL,
    webhook_secret_ref            VARCHAR(255) NOT NULL,
    previous_webhook_secret_ref   VARCHAR(255),
    pull_api_key_hash             VARCHAR(128),
    delivery_timeout_ms           INTEGER      NOT NULL DEFAULT 10000,
    max_delivery_attempts         SMALLINT     NOT NULL DEFAULT 10,
    notify_pending                BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active                     BOOLEAN      NOT NULL DEFAULT TRUE,
    metadata                      JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at                    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_platforms_code UNIQUE (code),
    CONSTRAINT uq_platforms_domain UNIQUE (domain),
    CONSTRAINT ck_platforms_code CHECK (code ~ '^[A-Z0-9]{2,8}$'),
    CONSTRAINT ck_platforms_webhook_https CHECK (webhook_url ~ '^https://'),
    CONSTRAINT ck_platforms_webhook_secret_ref CHECK (webhook_secret_ref ~ '^env://[A-Z][A-Z0-9_]*$'),
    CONSTRAINT ck_platforms_prev_webhook_secret_ref CHECK (previous_webhook_secret_ref IS NULL OR previous_webhook_secret_ref ~ '^env://[A-Z][A-Z0-9_]*$'),
    CONSTRAINT ck_platforms_timeout CHECK (delivery_timeout_ms BETWEEN 1000 AND 60000),
    CONSTRAINT ck_platforms_max_attempts CHECK (max_delivery_attempts BETWEEN 1 AND 50)
);

COMMENT ON COLUMN platforms.code IS 'Prefix order_id platform, mis. TK atau BLU.';
COMMENT ON COLUMN platforms.webhook_secret_ref IS 'Referensi env Vercel untuk HMAC secret webhook, format env://NAMA_ENV (mis. env://PLATFORM_TK_WEBHOOK_SECRET). Bukan secret plaintext.';

CREATE TRIGGER trg_platforms_updated_at
    BEFORE UPDATE ON platforms
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 3. vendor_credentials
-- ---------------------------------------------------------------------
CREATE TABLE vendor_credentials (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id               UUID         NOT NULL REFERENCES payment_vendors(id) ON DELETE RESTRICT,
    platform_id             UUID         REFERENCES platforms(id) ON DELETE RESTRICT,
    environment             VARCHAR(16)  NOT NULL,
    label                   VARCHAR(120) NOT NULL,
    merchant_identifier     VARCHAR(64),
    secret_ref              VARCHAR(255) NOT NULL,
    secret_fingerprint      VARCHAR(128),
    is_active               BOOLEAN      NOT NULL DEFAULT TRUE,
    is_default              BOOLEAN      NOT NULL DEFAULT FALSE,
    valid_from              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    valid_until             TIMESTAMPTZ,
    metadata                JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_vendor_credentials_label UNIQUE (vendor_id, label),
    CONSTRAINT ck_vendor_credentials_env CHECK (environment IN ('sandbox', 'production')),
    CONSTRAINT ck_vendor_credentials_secret_ref CHECK (secret_ref ~ '^env://[A-Z][A-Z0-9_]*$'),
    CONSTRAINT ck_vendor_credentials_validity CHECK (valid_until IS NULL OR valid_until > valid_from)
);

COMMENT ON TABLE vendor_credentials IS 'Credential akun vendor. Tidak pernah menyimpan Server Key / API key plaintext; hanya secret_ref berformat env://NAMA_ENV.';
COMMENT ON COLUMN vendor_credentials.platform_id IS 'NULL = credential bersama (dipakai semua platform). Terisi = credential khusus satu platform.';
COMMENT ON COLUMN vendor_credentials.secret_fingerprint IS 'Hash satu arah / penanda versi secret untuk audit rotasi, bukan secret itu sendiri.';

CREATE TRIGGER trg_vendor_credentials_updated_at
    BEFORE UPDATE ON vendor_credentials
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 4. routing_rules
-- ---------------------------------------------------------------------
CREATE TABLE routing_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id     UUID         NOT NULL REFERENCES platforms(id) ON DELETE RESTRICT,
    vendor_id       UUID         REFERENCES payment_vendors(id) ON DELETE RESTRICT,
    match_type      VARCHAR(16)  NOT NULL,
    pattern         VARCHAR(200) NOT NULL,
    match_rank      SMALLINT     GENERATED ALWAYS AS (
                        CASE match_type WHEN 'exact' THEN 1 WHEN 'prefix' THEN 2 WHEN 'regex' THEN 3 END
                    ) STORED,
    priority        INTEGER      NOT NULL DEFAULT 100,
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    valid_from      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    valid_until     TIMESTAMPTZ,
    description     VARCHAR(255),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_routing_rules_match_type CHECK (match_type IN ('exact', 'prefix', 'regex')),
    CONSTRAINT ck_routing_rules_pattern CHECK (length(pattern) BETWEEN 1 AND 200),
    CONSTRAINT ck_routing_rules_prefix CHECK (match_type <> 'prefix' OR pattern ~ '^[A-Za-z0-9._~-]+$'),
    CONSTRAINT ck_routing_rules_regex_anchored CHECK (match_type <> 'regex' OR pattern LIKE '^%'),
    CONSTRAINT ck_routing_rules_priority CHECK (priority >= 0),
    CONSTRAINT ck_routing_rules_validity CHECK (valid_until IS NULL OR valid_until > valid_from)
);

COMMENT ON COLUMN routing_rules.match_rank IS 'Urutan jenis rule: 1 = exact, 2 = prefix, 3 = regex.';
COMMENT ON COLUMN routing_rules.vendor_id IS 'NULL = berlaku untuk semua vendor.';

CREATE TRIGGER trg_routing_rules_updated_at
    BEFORE UPDATE ON routing_rules
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 5. payment_transactions (state kanonik)
-- ---------------------------------------------------------------------
CREATE TABLE payment_transactions (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id                 UUID          NOT NULL REFERENCES payment_vendors(id) ON DELETE RESTRICT,
    vendor_credential_id      UUID          NOT NULL REFERENCES vendor_credentials(id) ON DELETE RESTRICT,
    platform_id               UUID          REFERENCES platforms(id) ON DELETE RESTRICT,
    order_id                  VARCHAR(64)   NOT NULL,
    vendor_transaction_id     VARCHAR(100),
    normalized_status         VARCHAR(24)   NOT NULL DEFAULT 'PENDING',
    previous_status           VARCHAR(24),
    vendor_status             VARCHAR(40)   NOT NULL,
    vendor_status_code        VARCHAR(10),
    fraud_status              VARCHAR(20),
    payment_method            VARCHAR(40),
    payment_channel           VARCHAR(40),
    gross_amount              NUMERIC(18,2) NOT NULL,
    refunded_amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    currency                  CHAR(3)       NOT NULL DEFAULT 'IDR',
    paid_at                   TIMESTAMPTZ,
    expires_at                TIMESTAMPTZ,
    last_inbound_callback_id  UUID,
    status_version            INTEGER       NOT NULL DEFAULT 1,
    callback_count            INTEGER       NOT NULL DEFAULT 0,
    metadata                  JSONB         NOT NULL DEFAULT '{}'::jsonb,
    created_at                TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at                TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT uq_payment_transactions_credential_order UNIQUE (vendor_credential_id, order_id),
    CONSTRAINT ck_payment_transactions_order_id CHECK (order_id ~ '^[A-Za-z0-9._~-]{1,64}$'),
    CONSTRAINT ck_payment_transactions_status CHECK (normalized_status IN (
        'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED',
        'PARTIALLY_REFUNDED', 'REFUNDED', 'CHARGEBACK'
    )),
    CONSTRAINT ck_payment_transactions_prev_status CHECK (previous_status IS NULL OR previous_status IN (
        'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED',
        'PARTIALLY_REFUNDED', 'REFUNDED', 'CHARGEBACK'
    )),
    CONSTRAINT ck_payment_transactions_amount CHECK (gross_amount >= 0),
    CONSTRAINT ck_payment_transactions_refunded CHECK (refunded_amount >= 0 AND refunded_amount <= gross_amount),
    CONSTRAINT ck_payment_transactions_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_payment_transactions_paid_at CHECK (normalized_status <> 'PAID' OR paid_at IS NOT NULL)
);

COMMENT ON COLUMN payment_transactions.last_inbound_callback_id IS 'Referensi logis ke inbound_callbacks.id (tanpa FK untuk menghindari circular FK).';
COMMENT ON COLUMN payment_transactions.platform_id IS 'NULL bila order belum ter-route (unrouted).';

CREATE TRIGGER trg_payment_transactions_updated_at
    BEFORE UPDATE ON payment_transactions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 6. inbound_callbacks (raw log append-only)
-- ---------------------------------------------------------------------
CREATE TABLE inbound_callbacks (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id                 UUID         NOT NULL REFERENCES payment_vendors(id) ON DELETE RESTRICT,
    vendor_credential_id      UUID         REFERENCES vendor_credentials(id) ON DELETE RESTRICT,
    platform_id               UUID         REFERENCES platforms(id) ON DELETE RESTRICT,
    routing_rule_id           UUID         REFERENCES routing_rules(id) ON DELETE SET NULL,
    payment_transaction_id    UUID         REFERENCES payment_transactions(id) ON DELETE RESTRICT,
    source                    VARCHAR(20)  NOT NULL DEFAULT 'webhook',
    order_id                  VARCHAR(64),
    vendor_transaction_id     VARCHAR(100),
    vendor_status             VARCHAR(40),
    vendor_status_code        VARCHAR(10),
    normalized_status         VARCHAR(24),
    idempotency_key           VARCHAR(200) NOT NULL,
    is_duplicate              BOOLEAN      NOT NULL DEFAULT FALSE,
    signature_valid           BOOLEAN      NOT NULL,
    content_type              VARCHAR(100) NOT NULL DEFAULT 'application/json',
    raw_headers               JSONB        NOT NULL DEFAULT '{}'::jsonb,
    raw_payload               JSONB        NOT NULL,
    source_ip                 INET,
    http_status_acked         SMALLINT,
    ack_latency_ms            INTEGER,
    processing_status         VARCHAR(20)  NOT NULL DEFAULT 'received',
    routing_status            VARCHAR(20)  NOT NULL DEFAULT 'pending',
    processing_error          TEXT,
    received_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    processed_at              TIMESTAMPTZ,
    CONSTRAINT ck_inbound_callbacks_source CHECK (source IN ('webhook', 'reconciliation', 'manual')),
    CONSTRAINT ck_inbound_callbacks_processing CHECK (processing_status IN (
        'received', 'processed', 'duplicate', 'ignored', 'rejected', 'failed'
    )),
    CONSTRAINT ck_inbound_callbacks_routing CHECK (routing_status IN (
        'pending', 'routed', 'unrouted', 'overridden', 'conflict', 'not_applicable'
    )),
    CONSTRAINT ck_inbound_callbacks_normalized CHECK (normalized_status IS NULL OR normalized_status IN (
        'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED',
        'PARTIALLY_REFUNDED', 'REFUNDED', 'CHARGEBACK'
    )),
    CONSTRAINT ck_inbound_callbacks_rejected CHECK (signature_valid OR processing_status = 'rejected'),
    CONSTRAINT ck_inbound_callbacks_ack_latency CHECK (ack_latency_ms IS NULL OR ack_latency_ms >= 0)
);

COMMENT ON TABLE inbound_callbacks IS 'Raw event log setiap callback. Append-only; hanya kolom status pemrosesan/routing yang diperbarui.';
COMMENT ON COLUMN inbound_callbacks.routing_status IS 'unrouted = tidak ada rule cocok, menunggu override admin; overridden = diselesaikan admin.';

-- inbound_callbacks append-only: tidak ada updated_at, sehingga tidak perlu trigger set_updated_at.

-- ---------------------------------------------------------------------
-- 7. delivery_jobs (outbox + DLQ)
-- ---------------------------------------------------------------------
CREATE TABLE delivery_jobs (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id                  UUID         NOT NULL DEFAULT gen_random_uuid(),
    payment_transaction_id    UUID         NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
    inbound_callback_id       UUID         NOT NULL REFERENCES inbound_callbacks(id) ON DELETE RESTRICT,
    platform_id               UUID         NOT NULL REFERENCES platforms(id) ON DELETE RESTRICT,
    event_type                VARCHAR(40)  NOT NULL,
    normalized_status         VARCHAR(24)  NOT NULL,
    payload                   JSONB        NOT NULL,
    target_url                VARCHAR(500) NOT NULL,
    status                    VARCHAR(16)  NOT NULL DEFAULT 'pending',
    priority                  SMALLINT     NOT NULL DEFAULT 100,
    attempt_count             SMALLINT     NOT NULL DEFAULT 0,
    max_attempts              SMALLINT     NOT NULL DEFAULT 10,
    next_retry_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    locked_at                 TIMESTAMPTZ,
    locked_by                 VARCHAR(100),
    last_http_status          SMALLINT,
    last_error                TEXT,
    completion_method         VARCHAR(20),
    delivered_at              TIMESTAMPTZ,
    dead_lettered_at          TIMESTAMPTZ,
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_delivery_jobs_event_id UNIQUE (event_id),
    CONSTRAINT uq_delivery_jobs_callback UNIQUE (inbound_callback_id),
    CONSTRAINT ck_delivery_jobs_status CHECK (status IN (
        'pending', 'processing', 'retrying', 'delivered', 'dead', 'cancelled'
    )),
    CONSTRAINT ck_delivery_jobs_event_type CHECK (event_type IN (
        'payment.paid', 'payment.pending', 'payment.failed', 'payment.expired',
        'payment.refunded', 'payment.partially_refunded', 'payment.chargeback'
    )),
    CONSTRAINT ck_delivery_jobs_attempts CHECK (attempt_count >= 0 AND max_attempts BETWEEN 1 AND 50),
    CONSTRAINT ck_delivery_jobs_completion CHECK (completion_method IS NULL OR completion_method IN (
        'webhook', 'manual_replay', 'manual_fallback', 'platform_pull'
    )),
    CONSTRAINT ck_delivery_jobs_delivered CHECK (
        status <> 'delivered' OR (delivered_at IS NOT NULL AND completion_method IS NOT NULL)
    ),
    CONSTRAINT ck_delivery_jobs_dead CHECK (status <> 'dead' OR dead_lettered_at IS NOT NULL)
);

COMMENT ON COLUMN delivery_jobs.event_id IS 'Nilai X-Orchestrator-Event-Id. Stabil untuk semua retry dan replay job yang sama.';
COMMENT ON COLUMN delivery_jobs.status IS 'dead = berada di DLQ.';

CREATE TRIGGER trg_delivery_jobs_updated_at
    BEFORE UPDATE ON delivery_jobs
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 8. delivery_attempts (log append-only)
-- ---------------------------------------------------------------------
CREATE TABLE delivery_attempts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_job_id     UUID         NOT NULL REFERENCES delivery_jobs(id) ON DELETE RESTRICT,
    attempt_no          SMALLINT     NOT NULL,
    trigger_source      VARCHAR(20)  NOT NULL DEFAULT 'worker',
    request_url         VARCHAR(500) NOT NULL,
    request_headers     JSONB        NOT NULL DEFAULT '{}'::jsonb,
    response_status     SMALLINT,
    response_body       TEXT,
    duration_ms         INTEGER,
    succeeded           BOOLEAN      NOT NULL,
    error_class         VARCHAR(40),
    error_message       TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_delivery_attempts_job_no UNIQUE (delivery_job_id, attempt_no),
    CONSTRAINT ck_delivery_attempts_no CHECK (attempt_no >= 1),
    CONSTRAINT ck_delivery_attempts_trigger CHECK (trigger_source IN ('worker', 'manual_replay')),
    CONSTRAINT ck_delivery_attempts_duration CHECK (duration_ms IS NULL OR duration_ms >= 0),
    CONSTRAINT ck_delivery_attempts_success CHECK (NOT succeeded OR (response_status BETWEEN 200 AND 299))
);

COMMENT ON COLUMN delivery_attempts.request_headers IS 'Header request yang dikirim; nilai signature boleh disimpan, secret tidak pernah disimpan.';

-- ---------------------------------------------------------------------
-- 9. replay_audit_logs (audit append-only)
-- ---------------------------------------------------------------------
CREATE TABLE replay_audit_logs (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id                  UUID,
    action                    VARCHAR(30)  NOT NULL,
    actor_type                VARCHAR(16)  NOT NULL,
    actor_id                  VARCHAR(120) NOT NULL,
    reason                    TEXT         NOT NULL,
    delivery_job_id           UUID         REFERENCES delivery_jobs(id) ON DELETE RESTRICT,
    inbound_callback_id       UUID         REFERENCES inbound_callbacks(id) ON DELETE RESTRICT,
    payment_transaction_id    UUID         REFERENCES payment_transactions(id) ON DELETE RESTRICT,
    platform_id               UUID         REFERENCES platforms(id) ON DELETE RESTRICT,
    previous_state            JSONB        NOT NULL DEFAULT '{}'::jsonb,
    new_state                 JSONB        NOT NULL DEFAULT '{}'::jsonb,
    request_id                VARCHAR(100),
    ip_address                INET,
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_replay_audit_logs_action CHECK (action IN (
        'manual_replay', 'batch_replay', 'override_routing', 'fallback_mark_paid',
        'status_pull', 'cancel_job', 'reconcile'
    )),
    CONSTRAINT ck_replay_audit_logs_actor CHECK (actor_type IN ('admin', 'system', 'platform')),
    CONSTRAINT ck_replay_audit_logs_reason CHECK (length(btrim(reason)) > 0),
    CONSTRAINT ck_replay_audit_logs_target CHECK (
        delivery_job_id IS NOT NULL OR inbound_callback_id IS NOT NULL OR payment_transaction_id IS NOT NULL
    )
);

COMMIT;

BEGIN;

-- ---------------------------------------------------------------------
-- 4.1 Worker polling: partial index untuk SELECT ... FOR UPDATE SKIP LOCKED
-- ---------------------------------------------------------------------
CREATE INDEX idx_delivery_jobs_worker_poll
    ON delivery_jobs (next_retry_at, priority)
    WHERE status IN ('pending', 'retrying');

-- ---------------------------------------------------------------------
-- 4.2 DLQ & unrouted callbacks (partial index)
-- ---------------------------------------------------------------------
CREATE INDEX idx_delivery_jobs_dlq
    ON delivery_jobs (platform_id, dead_lettered_at DESC)
    WHERE status = 'dead';

CREATE INDEX idx_inbound_callbacks_unrouted
    ON inbound_callbacks (received_at DESC)
    WHERE routing_status = 'unrouted';

-- Job macet di status processing (worker crash) untuk dipulihkan reaper
CREATE INDEX idx_delivery_jobs_processing_locked
    ON delivery_jobs (locked_at)
    WHERE status = 'processing';

-- ---------------------------------------------------------------------
-- 4.3 Dashboard / rekonsiliasi + idempotency
-- ---------------------------------------------------------------------
CREATE INDEX idx_payment_transactions_platform_status_paid
    ON payment_transactions (platform_id, normalized_status, paid_at DESC);

-- Idempotency inbound: hanya satu event kanonik per idempotency_key
CREATE UNIQUE INDEX uq_inbound_callbacks_idempotency
    ON inbound_callbacks (vendor_id, idempotency_key)
    WHERE is_duplicate = FALSE AND signature_valid = TRUE;

-- Idempotency transaksi: uq_payment_transactions_credential_order (UNIQUE constraint)
-- sudah membuat unique B-Tree index (vendor_credential_id, order_id).

-- Satu credential default aktif per vendor + environment + scope platform
CREATE UNIQUE INDEX uq_vendor_credentials_default
    ON vendor_credentials (vendor_id, environment, COALESCE(platform_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE is_default = TRUE AND is_active = TRUE;

-- Routing resolver: rule aktif terurut jenis lalu prioritas
CREATE INDEX idx_routing_rules_active_order
    ON routing_rules (match_rank, priority)
    WHERE is_active = TRUE;

CREATE UNIQUE INDEX uq_routing_rules_pattern
    ON routing_rules (COALESCE(vendor_id, '00000000-0000-0000-0000-000000000000'::uuid), match_type, pattern)
    WHERE is_active = TRUE;

-- Lookup credential berdasarkan merchant identifier (multi-akun)
CREATE INDEX idx_vendor_credentials_merchant
    ON vendor_credentials (vendor_id, merchant_identifier)
    WHERE is_active = TRUE;

-- FK pendukung join & pengecekan ON DELETE
CREATE INDEX idx_inbound_callbacks_transaction
    ON inbound_callbacks (payment_transaction_id, received_at DESC);

CREATE INDEX idx_delivery_jobs_transaction
    ON delivery_jobs (payment_transaction_id);

CREATE INDEX idx_delivery_jobs_platform_status
    ON delivery_jobs (platform_id, status, created_at DESC);

-- ---------------------------------------------------------------------
-- 4.4 BRIN untuk tabel log append-only
-- ---------------------------------------------------------------------
CREATE INDEX idx_inbound_callbacks_received_at_brin
    ON inbound_callbacks USING BRIN (received_at) WITH (pages_per_range = 32);

CREATE INDEX idx_delivery_attempts_created_at_brin
    ON delivery_attempts USING BRIN (created_at) WITH (pages_per_range = 32);

CREATE INDEX idx_replay_audit_logs_created_at_brin
    ON replay_audit_logs USING BRIN (created_at) WITH (pages_per_range = 32);

-- ---------------------------------------------------------------------
-- 4.5 GIN selektif (jsonb_path_ops)
-- ---------------------------------------------------------------------
CREATE INDEX idx_inbound_callbacks_payload_gin
    ON inbound_callbacks USING GIN (raw_payload jsonb_path_ops);

-- ---------------------------------------------------------------------
-- 4.6 Pattern / prefix index untuk order_id
-- ---------------------------------------------------------------------
CREATE INDEX idx_payment_transactions_order_id_pattern
    ON payment_transactions (order_id varchar_pattern_ops);

CREATE INDEX idx_inbound_callbacks_order_id_pattern
    ON inbound_callbacks (order_id varchar_pattern_ops);

-- Pencarian order lintas akun/vendor secara exact
CREATE INDEX idx_payment_transactions_order_id
    ON payment_transactions (order_id);

-- ---------------------------------------------------------------------
-- 4.7 Index pendukung kolom FK (join & pengecekan ON DELETE parent)
-- ---------------------------------------------------------------------
CREATE INDEX idx_vendor_credentials_platform
    ON vendor_credentials (platform_id)
    WHERE platform_id IS NOT NULL;

CREATE INDEX idx_routing_rules_platform
    ON routing_rules (platform_id);

CREATE INDEX idx_routing_rules_vendor
    ON routing_rules (vendor_id)
    WHERE vendor_id IS NOT NULL;

CREATE INDEX idx_inbound_callbacks_credential
    ON inbound_callbacks (vendor_credential_id);

CREATE INDEX idx_inbound_callbacks_platform
    ON inbound_callbacks (platform_id, received_at DESC)
    WHERE platform_id IS NOT NULL;

CREATE INDEX idx_inbound_callbacks_routing_rule
    ON inbound_callbacks (routing_rule_id)
    WHERE routing_rule_id IS NOT NULL;

CREATE INDEX idx_payment_transactions_vendor
    ON payment_transactions (vendor_id);

CREATE INDEX idx_replay_audit_logs_job
    ON replay_audit_logs (delivery_job_id, created_at DESC)
    WHERE delivery_job_id IS NOT NULL;

CREATE INDEX idx_replay_audit_logs_callback
    ON replay_audit_logs (inbound_callback_id)
    WHERE inbound_callback_id IS NOT NULL;

CREATE INDEX idx_replay_audit_logs_transaction
    ON replay_audit_logs (payment_transaction_id)
    WHERE payment_transaction_id IS NOT NULL;

CREATE INDEX idx_replay_audit_logs_platform
    ON replay_audit_logs (platform_id, created_at DESC)
    WHERE platform_id IS NOT NULL;

CREATE INDEX idx_replay_audit_logs_batch
    ON replay_audit_logs (batch_id)
    WHERE batch_id IS NOT NULL;

COMMIT;

ALTER TABLE delivery_jobs SET (
    fillfactor = 80,
    autovacuum_vacuum_scale_factor = 0.02,
    autovacuum_analyze_scale_factor = 0.01
);

ALTER TABLE payment_transactions SET (
    fillfactor = 85,
    autovacuum_vacuum_scale_factor = 0.05
);

ALTER TABLE inbound_callbacks SET (
    autovacuum_vacuum_insert_scale_factor = 0.05
);
