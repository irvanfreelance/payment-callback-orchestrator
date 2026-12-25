# ERD — Payment Gateway Callback Orchestrator (PostgreSQL 16+)

| Item | Detail |
|---|---|
| Dokumen terkait | [`prd.md`](./prd.md) |
| Database | PostgreSQL 16 atau lebih baru (diuji pada PostgreSQL 17) |
| Versi dokumen | 1.1 (diselaraskan: pola ENV + secret_ref) |
| Tanggal | 24 Desember 2026 |

Dokumen ini berisi diagram ERD, keputusan desain, DDL lengkap, strategi indexing, dan seed data realistis untuk 5 skenario end-to-end.

---

## 1. Diagram ERD

```mermaid
erDiagram
    payment_vendors ||--o{ vendor_credentials : "memiliki"
    platforms |o--o{ vendor_credentials : "credential khusus (opsional)"
    payment_vendors |o--o{ routing_rules : "rule khusus vendor (opsional)"
    platforms ||--o{ routing_rules : "tujuan"
    payment_vendors ||--o{ inbound_callbacks : "asal callback"
    vendor_credentials |o--o{ inbound_callbacks : "terverifikasi dengan"
    routing_rules |o--o{ inbound_callbacks : "cocok dengan"
    platforms |o--o{ inbound_callbacks : "tujuan hasil routing"
    payment_transactions |o--o{ inbound_callbacks : "terkait"
    payment_vendors ||--o{ payment_transactions : "diproses oleh"
    vendor_credentials ||--o{ payment_transactions : "memakai akun"
    platforms |o--o{ payment_transactions : "pemilik order"
    payment_transactions ||--o{ delivery_jobs : "menghasilkan"
    inbound_callbacks ||--o{ delivery_jobs : "memicu"
    platforms ||--o{ delivery_jobs : "dikirim ke"
    delivery_jobs ||--o{ delivery_attempts : "dicoba"
    delivery_jobs |o--o{ replay_audit_logs : "direplay"
    inbound_callbacks |o--o{ replay_audit_logs : "di-resolve"
    payment_transactions |o--o{ replay_audit_logs : "difallback"
    platforms |o--o{ replay_audit_logs : "terkait"

    payment_vendors {
        uuid id PK
        varchar code UK
        varchar name
        varchar adapter_key
        boolean is_active
        jsonb config
        timestamptz created_at
        timestamptz updated_at
    }

    vendor_credentials {
        uuid id PK
        uuid vendor_id FK
        uuid platform_id FK "nullable, shared bila NULL"
        varchar environment
        varchar label UK "unik per vendor"
        varchar merchant_identifier
        varchar secret_ref
        varchar secret_fingerprint
        boolean is_active
        boolean is_default
        timestamptz valid_from
        timestamptz valid_until
        jsonb metadata
        timestamptz created_at
        timestamptz updated_at
    }

    platforms {
        uuid id PK
        varchar code UK
        varchar name
        varchar domain UK
        varchar webhook_url
        varchar webhook_secret_ref
        varchar previous_webhook_secret_ref
        varchar pull_api_key_hash
        integer delivery_timeout_ms
        smallint max_delivery_attempts
        boolean notify_pending
        boolean is_active
        jsonb metadata
        timestamptz created_at
        timestamptz updated_at
    }

    routing_rules {
        uuid id PK
        uuid platform_id FK
        uuid vendor_id FK "nullable, semua vendor bila NULL"
        varchar match_type
        varchar pattern
        smallint match_rank "generated"
        integer priority
        boolean is_active
        timestamptz valid_from
        timestamptz valid_until
        varchar description
        timestamptz created_at
        timestamptz updated_at
    }

    inbound_callbacks {
        uuid id PK
        uuid vendor_id FK
        uuid vendor_credential_id FK
        uuid platform_id FK
        uuid routing_rule_id FK
        uuid payment_transaction_id FK
        varchar source
        varchar order_id
        varchar vendor_transaction_id
        varchar vendor_status
        varchar vendor_status_code
        varchar normalized_status
        varchar idempotency_key
        boolean is_duplicate
        boolean signature_valid
        varchar content_type
        jsonb raw_headers
        jsonb raw_payload
        inet source_ip
        smallint http_status_acked
        integer ack_latency_ms
        varchar processing_status
        varchar routing_status
        text processing_error
        timestamptz received_at
        timestamptz processed_at
    }

    payment_transactions {
        uuid id PK
        uuid vendor_id FK
        uuid vendor_credential_id FK
        uuid platform_id FK
        varchar order_id
        varchar vendor_transaction_id
        varchar normalized_status
        varchar previous_status
        varchar vendor_status
        varchar vendor_status_code
        varchar fraud_status
        varchar payment_method
        varchar payment_channel
        numeric gross_amount
        numeric refunded_amount
        char currency
        timestamptz paid_at
        timestamptz expires_at
        uuid last_inbound_callback_id "referensi logis"
        integer status_version
        integer callback_count
        jsonb metadata
        timestamptz created_at
        timestamptz updated_at
    }

    delivery_jobs {
        uuid id PK
        uuid event_id UK
        uuid payment_transaction_id FK
        uuid inbound_callback_id FK
        uuid platform_id FK
        varchar event_type
        varchar normalized_status
        jsonb payload
        varchar target_url
        varchar status
        smallint priority
        smallint attempt_count
        smallint max_attempts
        timestamptz next_retry_at
        timestamptz locked_at
        varchar locked_by
        smallint last_http_status
        text last_error
        varchar completion_method
        timestamptz delivered_at
        timestamptz dead_lettered_at
        timestamptz created_at
        timestamptz updated_at
    }

    delivery_attempts {
        uuid id PK
        uuid delivery_job_id FK
        smallint attempt_no
        varchar trigger_source
        varchar request_url
        jsonb request_headers
        smallint response_status
        text response_body
        integer duration_ms
        boolean succeeded
        varchar error_class
        text error_message
        timestamptz created_at
    }

    replay_audit_logs {
        uuid id PK
        uuid batch_id
        varchar action
        varchar actor_type
        varchar actor_id
        text reason
        uuid delivery_job_id FK
        uuid inbound_callback_id FK
        uuid payment_transaction_id FK
        uuid platform_id FK
        jsonb previous_state
        jsonb new_state
        varchar request_id
        inet ip_address
        timestamptz created_at
    }
```

---

## 2. Penjelasan Entitas & Keputusan Desain

### 2.1 Daftar entitas

| Tabel | Jenis | Fungsi |
|---|---|---|
| `payment_vendors` | Master | Daftar vendor payment gateway (`midtrans`, `xendit`, ...). Menambah vendor = menambah baris + adapter. |
| `vendor_credentials` | Master | Akun/credential per vendor per environment (sandbox/production), opsional khusus satu platform. Hanya menyimpan **referensi secret**, bukan key plaintext. |
| `platforms` | Master | Platform tujuan (`TK` = teladankids.com, `BLU` = bisnislevelup.id) beserta URL webhook dan referensi secret HMAC. |
| `routing_rules` | Konfigurasi | Aturan pemetaan `order_id` → platform (`exact`, `prefix`, `regex`) dengan prioritas. |
| `inbound_callbacks` | Log append-only | Setiap callback/hasil rekonsiliasi yang diterima, lengkap dengan raw payload dan headers. |
| `payment_transactions` | State kanonik | Satu baris per order per akun vendor, menyimpan status ternormalisasi terkini. |
| `delivery_jobs` | Antrean (outbox) | Satu job pengiriman event ke platform; juga menjadi DLQ saat `status = 'dead'`. |
| `delivery_attempts` | Log append-only | Riwayat setiap percobaan HTTP ke platform (otomatis maupun hasil replay). |
| `replay_audit_logs` | Audit append-only | Catatan semua aksi manual: replay, batch replay, override routing, fallback mark-paid, status pull. |

### 2.2 Keputusan desain PostgreSQL

1. **Primary key `UUID` (`gen_random_uuid()`).** Aman diekspos di API/header (`event_id`), tidak membocorkan jumlah transaksi, dan mudah digabung lintas environment. Trade-off: UUID v4 acak menyebabkan insert acak di B-Tree. Bila volume sangat tinggi, aplikasi dapat mengganti ke UUID v7 (time-ordered) tanpa mengubah tipe kolom.
2. **`TIMESTAMPTZ` untuk semua waktu.** Menyimpan instan waktu absolut; tampilan dikonversi ke WIB di aplikasi. Menghindari ambiguitas zona waktu pada audit dan rekonsiliasi.
3. **`NUMERIC(18,2)` untuk nominal.** Eksak (bukan floating point). Mata uang disimpan terpisah di `currency CHAR(3)` (default `IDR`).
4. **`JSONB` untuk payload vendor dan metadata.** Setiap vendor punya struktur payload berbeda; JSONB menjaga core table tetap stabil saat vendor baru ditambahkan. Field yang sering difilter (status, order_id, amount) tetap dipromosikan menjadi kolom biasa.
5. **Pemisahan tanggung jawab data:**
   - `inbound_callbacks` = **apa yang diterima** (mentah, tidak diubah kecuali kolom status pemrosesan).
   - `payment_transactions` = **kondisi terkini** order (kanonik).
   - `delivery_jobs` = **apa yang harus dikirim** (antrean + DLQ).
   - `delivery_attempts` = **apa yang terjadi saat dikirim** (riwayat HTTP).
   - `replay_audit_logs` = **siapa mengubah apa secara manual dan mengapa**.
   
   Pemisahan ini membuat log bervolume tinggi tidak mengganggu tabel state yang sering di-update, dan memudahkan retention/partitioning per jenis data.
6. **Status sebagai `VARCHAR` + `CHECK`, bukan `ENUM`.** Menambah nilai status baru cukup mengubah constraint, tanpa `ALTER TYPE` yang lebih kaku.
7. **Idempotency inbound** memakai partial unique index pada `(vendor_id, idempotency_key)` untuk baris yang **bukan duplikat** dan signature-nya valid. Dengan begitu duplikat tetap tersimpan untuk audit, tetapi hanya satu event kanonik yang diproses.
8. **Tidak ada FK dari `payment_transactions.last_inbound_callback_id`** ke `inbound_callbacks`, untuk menghindari circular FK. Callback menunjuk ke transaksi melalui `inbound_callbacks.payment_transaction_id`.
9. **Multi-akun:** keunikan order adalah `(vendor_credential_id, order_id)`, sehingga `order_id` yang sama boleh ada di sandbox dan production, atau di akun vendor yang berbeda.
10. **Secret management (pola `ENV + secret_ref`):** secret disimpan di Vercel Environment Variables. `vendor_credentials.secret_ref` dan `platforms.webhook_secret_ref` hanya menyimpan referensi berformat `env://NAMA_ENV` (misalnya `env://MIDTRANS_PROD_SERVER_KEY`, `env://PLATFORM_TK_WEBHOOK_SECRET`). Tidak ada kolom untuk key plaintext. Kolom terenkripsi AES-256-GCM hanya ditambahkan melalui migrasi bila kelak diperlukan input credential multi-tenant dinamis dari UI.
11. **Trigger `set_updated_at`** dipasang pada semua tabel master/state yang memiliki `updated_at`. Tabel append-only (`inbound_callbacks`, `delivery_attempts`, `replay_audit_logs`) tidak memiliki `updated_at` maupun trigger tersebut; `inbound_callbacks` hanya diperbarui pada kolom status pemrosesan/routing.

---

## 3. Full DDL PostgreSQL 16+

```sql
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
    order_id                  VARCHAR(128)  NOT NULL,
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
    CONSTRAINT ck_payment_transactions_order_id CHECK (order_id ~ '^[A-Za-z0-9._~-]{1,128}$'),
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
    order_id                  VARCHAR(128),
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
```


---

## 4. Optimasi Indexing PostgreSQL

```sql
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
```

### 4.8 Alasan teknis tiap index

| Index | Jenis | Alasan |
|---|---|---|
| `idx_delivery_jobs_worker_poll` | Partial B-Tree `(next_retry_at, priority)` | Worker hanya mencari job `pending`/`retrying` yang sudah jatuh tempo (`next_retry_at <= now()`). Job `delivered` biasanya mendominasi tabel; dengan partial index, ukurannya hanya sebesar backlog aktif sehingga tetap kecil dan *cache-resident* walau total job jutaan. Urutan `next_retry_at` mendukung range scan `<= now()`, lalu `priority` membantu pengurutan. |
| `idx_delivery_jobs_dlq` | Partial B-Tree | DLQ adalah subset kecil (`status = 'dead'`). Admin melihat DLQ per platform, terbaru dulu. |
| `idx_inbound_callbacks_unrouted` | Partial B-Tree | Antrean unrouted seharusnya sangat kecil dibanding total callback; partial index membuat daftar unrouted murah. |
| `idx_delivery_jobs_processing_locked` | Partial B-Tree | Reaper mencari job `processing` yang lock-nya kedaluwarsa (worker mati) untuk dikembalikan ke `retrying`. |
| `idx_payment_transactions_platform_status_paid` | Composite B-Tree | Query dashboard/rekonsiliasi selalu memfilter `platform_id` dan `normalized_status`, lalu mengurutkan `paid_at DESC`. Urutan kolom equality → equality → sort/range memungkinkan index-only scan tanpa sort tambahan. |
| `uq_inbound_callbacks_idempotency` | Partial UNIQUE | Menjamin idempotency di level database: dua proses paralel yang menerima callback sama tidak bisa sama-sama menyisipkan event kanonik. Duplikat (`is_duplicate = true`) dan callback signature invalid dikecualikan agar tetap bisa dicatat. |
| `uq_payment_transactions_credential_order` | UNIQUE (constraint) | Satu baris kanonik per order per akun vendor; menjadi target `INSERT ... ON CONFLICT`. |
| `uq_vendor_credentials_default` | Partial UNIQUE + `COALESCE` | Mencegah dua credential default untuk vendor/environment/scope yang sama. `COALESCE` diperlukan karena `NULL` dianggap berbeda di unique index biasa. |
| `idx_routing_rules_active_order` | Partial B-Tree | Routing dipanggil untuk setiap callback; jumlah rule kecil, tetapi urutan `match_rank, priority` menghindari sort. |
| `idx_inbound_callbacks_received_at_brin` | BRIN | Tabel append-only yang terurut secara alami berdasarkan `received_at` (korelasi fisik tinggi). BRIN hanya menyimpan min/max per rentang halaman, ukurannya sangat kecil (KB vs MB pada B-Tree) dan overhead tulisnya minimal. Cocok untuk query rentang waktu (laporan harian, retention). |
| `idx_delivery_attempts_created_at_brin` | BRIN | Sama seperti di atas; attempt bertambah secara kronologis. |
| `idx_replay_audit_logs_created_at_brin` | BRIN | Audit log juga append-only dan biasanya dibaca per rentang waktu. |
| Index pendukung FK (bagian 4.7) | B-Tree (sebagian partial) | PostgreSQL tidak otomatis membuat index pada kolom FK. Tanpa index ini, join dari tabel parent dan pengecekan `ON DELETE RESTRICT` saat baris master dihapus harus men-scan tabel child. Index dibuat partial bila kolom FK sering bernilai NULL. |
| `idx_inbound_callbacks_payload_gin` | GIN `jsonb_path_ops` | Untuk investigasi: mencari callback berdasarkan field di dalam payload vendor (mis. `raw_payload @> '{"transaction_id": "..."}'` atau `va_numbers`). `jsonb_path_ops` hanya mendukung operator `@>`, tetapi lebih kecil dan lebih cepat daripada `jsonb_ops` default. |
| `idx_payment_transactions_order_id_pattern` | B-Tree `varchar_pattern_ops` | Bila database memakai collation non-`C` (umum pada instalasi dengan locale seperti `en_US.UTF-8`), B-Tree biasa **tidak** bisa dipakai untuk `LIKE 'TK-%'`. `varchar_pattern_ops` membandingkan karakter per karakter sehingga prefix search bisa memakai index. |
| `idx_inbound_callbacks_order_id_pattern` | B-Tree `varchar_pattern_ops` | Pencarian riwayat callback berdasarkan prefix order/platform. |
| `idx_payment_transactions_order_id` | B-Tree default | Lookup exact `order_id` dari admin/pull API tanpa mengetahui akun vendor. |

**Trade-off GIN.** Index GIN memperlambat penulisan karena satu insert dapat memperbarui banyak entry (mitigasi: *pending list* dengan `fastupdate = on`, default). Untuk tabel raw log dengan throughput tinggi, pertimbangkan:

- Tidak membuat GIN bila investigasi payload jarang dan bisa dilakukan dengan filter kolom biasa + BRIN rentang waktu.
- Atau membuat GIN hanya pada partisi terbaru.
- Pantau ukuran index dengan `pg_relation_size('idx_inbound_callbacks_payload_gin')`.

**Catatan BRIN.** BRIN efektif hanya jika urutan fisik baris berkorelasi dengan nilai kolom. Update besar yang memindahkan baris dapat menurunkan korelasi; `inbound_callbacks` hanya memperbarui kolom status sehingga HOT update biasanya menjaga lokasi baris. Periksa dengan:

```sql
SELECT correlation FROM pg_stats
WHERE tablename = 'inbound_callbacks' AND attname = 'received_at';
```

### 4.9 Contoh query produksi utama

**a) Worker claim job — `FOR UPDATE SKIP LOCKED`**

```sql
WITH picked AS (
    SELECT id
    FROM delivery_jobs
    WHERE status IN ('pending', 'retrying')
      AND next_retry_at <= now()
    ORDER BY next_retry_at, priority
    LIMIT 20
    FOR UPDATE SKIP LOCKED
)
UPDATE delivery_jobs AS dj
SET status     = 'processing',
    locked_at  = now(),
    locked_by  = $1            -- identitas worker, mis. 'worker-a-01'
FROM picked
WHERE dj.id = picked.id
RETURNING dj.*;
```

Beberapa worker bisa berjalan paralel: baris yang sudah dikunci worker lain dilewati, bukan ditunggu. Setelah attempt selesai, worker mengubah status menjadi `delivered`, `retrying` (dengan `next_retry_at` baru), atau `dead`.

**b) Routing resolver — exact > prefix > regex, lalu priority**

```sql
SELECT r.id AS routing_rule_id,
       r.platform_id,
       r.match_type,
       r.pattern
FROM routing_rules r
JOIN platforms p ON p.id = r.platform_id AND p.is_active = TRUE
WHERE r.is_active = TRUE
  AND r.valid_from <= now()
  AND (r.valid_until IS NULL OR r.valid_until > now())
  AND (r.vendor_id IS NULL OR r.vendor_id = $2)   -- $2 = vendor_id callback
  AND (
        (r.match_type = 'exact'  AND $1 = r.pattern)
     OR (r.match_type = 'prefix' AND $1 LIKE r.pattern || '%')
     OR (r.match_type = 'regex'  AND $1 ~ r.pattern)
  )
ORDER BY r.match_rank,
         r.priority,
         length(r.pattern) DESC
LIMIT 1;
-- $1 = order_id, contoh 'TK-20261224-000101'
-- Tidak ada baris → routing_status = 'unrouted'
```

Catatan: pencocokan dilakukan dari sisi rule (jumlah rule kecil, biasanya < 100), sehingga yang diindeks adalah rule aktif, bukan `order_id`. Index `varchar_pattern_ops` pada `order_id` dipakai untuk kebutuhan sebaliknya: mencari transaksi/callback berdasarkan prefix platform.

**c) Idempotent insert inbound**

```sql
INSERT INTO inbound_callbacks (
    vendor_id, vendor_credential_id, order_id, vendor_transaction_id,
    vendor_status, vendor_status_code, idempotency_key,
    signature_valid, raw_headers, raw_payload, source_ip
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9, $10
)
ON CONFLICT (vendor_id, idempotency_key)
    WHERE is_duplicate = FALSE AND signature_valid = TRUE
DO NOTHING
RETURNING id;
-- Tidak ada baris kembali → event sudah pernah diproses → simpan sebagai duplikat:
-- INSERT ... is_duplicate = TRUE, processing_status = 'duplicate', routing_status = 'not_applicable'
```

**d) Reconciliation check — order PAID yang belum terkirim ke platform**

```sql
SELECT pt.order_id,
       pt.normalized_status,
       pt.gross_amount,
       pt.paid_at,
       dj.status          AS delivery_status,
       dj.attempt_count,
       dj.last_http_status,
       dj.last_error
FROM payment_transactions pt
JOIN delivery_jobs dj ON dj.payment_transaction_id = pt.id
WHERE pt.platform_id = $1
  AND pt.normalized_status = 'PAID'
  AND pt.paid_at >= $2
  AND pt.paid_at <  $3
  AND dj.status <> 'delivered'
ORDER BY pt.paid_at DESC;
```

**e) Pencarian prefix order per platform**

```sql
SELECT order_id, normalized_status, gross_amount, created_at
FROM payment_transactions
WHERE order_id LIKE 'BLU-%'
ORDER BY order_id
LIMIT 100;
```

**f) Pemulihan job macet (reaper)**

```sql
UPDATE delivery_jobs
SET status = 'retrying',
    locked_at = NULL,
    locked_by = NULL,
    next_retry_at = now()
WHERE status = 'processing'
  AND locked_at < now() - interval '5 minutes';
```

### 4.10 Catatan maintenance

**Autovacuum.** `delivery_jobs` dan `payment_transactions` sering di-*update* (status, attempt, lock). Agar HOT update efektif dan tidak terjadi bloat:

```sql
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
```

- Pantau dead tuples: `SELECT relname, n_live_tup, n_dead_tup, last_autovacuum FROM pg_stat_user_tables;`
- Pantau pemakaian index: `SELECT indexrelname, idx_scan FROM pg_stat_user_indexes ORDER BY idx_scan;` — index yang tidak pernah dipakai bisa dihapus.
- Retention: hapus/arsipkan attempt & raw callback lama sesuai kebijakan (mis. raw callback 1 tahun, audit ≥ 1 tahun). `DELETE` massal pada tabel besar sebaiknya diganti detach partisi bila sudah dipartisi.

**Partitioning bulanan (masa depan).** Saat `inbound_callbacks` / `delivery_attempts` mencapai puluhan juta baris, gunakan `PARTITION BY RANGE (received_at)` / `(created_at)`:

```sql
-- Contoh rencana (belum diterapkan di DDL utama):
-- CREATE TABLE inbound_callbacks (
--     ...
--     PRIMARY KEY (id, received_at)
-- ) PARTITION BY RANGE (received_at);
--
-- CREATE TABLE inbound_callbacks_2026_12 PARTITION OF inbound_callbacks
--     FOR VALUES FROM ('2026-12-01 00:00:00+07') TO ('2027-01-01 00:00:00+07');
```

Konsekuensi yang harus disiapkan sebelum partitioning:

- PostgreSQL mewajibkan **partition key menjadi bagian dari setiap PRIMARY KEY/UNIQUE**. Artinya `PRIMARY KEY (id)` menjadi `(id, received_at)`, dan unique idempotency global `uq_inbound_callbacks_idempotency` tidak bisa ditegakkan lintas partisi. Solusinya: tabel kecil terpisah `inbound_idempotency_keys (vendor_id, idempotency_key, first_callback_id, first_received_at)` dengan PK `(vendor_id, idempotency_key)`, atau menyandarkan idempotency pada `payment_transactions` + pengecekan riwayat.
- FK dari `delivery_jobs.inbound_callback_id` ke tabel berpartisi harus mereferensikan key yang menyertakan partition key, atau diganti referensi logis.
- Index BRIN menjadi kurang penting setelah partisi bulanan, karena *partition pruning* sudah membatasi rentang waktu; BRIN tetap berguna di dalam partisi besar.
- Gunakan `pg_partman` atau job terjadwal untuk membuat partisi bulan berikutnya.

---

## 5. Realistic Seed Data

Semua UUID ditulis eksplisit agar relasi FK konsisten dan mudah ditelusuri.

```sql
BEGIN;

-- ---------------------------------------------------------------------
-- 5.1 Vendors
-- ---------------------------------------------------------------------
INSERT INTO payment_vendors (id, code, name, adapter_key, is_active, config) VALUES
('11111111-1111-4111-8111-000000000001', 'midtrans', 'Midtrans', 'midtrans', TRUE,
 '{"signature":"sha512","signature_formula":"order_id+status_code+gross_amount+server_key","max_order_id_length":128,"callback_content_type":"application/json"}'::jsonb),
('11111111-1111-4111-8111-000000000002', 'xendit', 'Xendit', 'xendit', FALSE,
 '{"signature":"callback_token","signature_header":"x-callback-token","order_id_field":"external_id","max_order_id_length":64}'::jsonb);

-- ---------------------------------------------------------------------
-- 5.2 Platforms
-- ---------------------------------------------------------------------
INSERT INTO platforms (id, code, name, domain, webhook_url, webhook_secret_ref, delivery_timeout_ms, max_delivery_attempts, notify_pending, metadata) VALUES
('33333333-3333-4333-8333-000000000001', 'TK',  'Teladan Kids',     'teladankids.com',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 'env://PLATFORM_TK_WEBHOOK_SECRET', 10000, 10, FALSE,
 '{"business":"kelas online anak","pic":"tim finance Teladan Kids"}'::jsonb),
('33333333-3333-4333-8333-000000000002', 'BLU', 'Bisnis Level Up', 'bisnislevelup.id',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 'env://PLATFORM_BLU_WEBHOOK_SECRET', 10000, 10, TRUE,
 '{"business":"kelas & membership bisnis","pic":"tim operasional Bisnis Level Up"}'::jsonb);

-- ---------------------------------------------------------------------
-- 5.3 Vendor credentials (shared Midtrans: production + sandbox)
-- ---------------------------------------------------------------------
INSERT INTO vendor_credentials (
    id, vendor_id, platform_id, environment, label, merchant_identifier,
    secret_ref, secret_fingerprint, is_active, is_default, metadata
) VALUES
('22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001', NULL, 'production',
 'Midtrans Production - Shared TK & BLU', 'G123456789',
 'env://MIDTRANS_PROD_SERVER_KEY',
 'sha256:7b1e9c0a4d2f', TRUE, TRUE,
 '{"shared_by":["TK","BLU"],"note":"Server Key tidak disimpan di database"}'::jsonb),
('22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000001', NULL, 'sandbox',
 'Midtrans Sandbox - Shared TK & BLU', 'G987654321',
 'env://MIDTRANS_SANDBOX_SERVER_KEY',
 'sha256:1c4d8e2b9a07', TRUE, TRUE,
 '{"shared_by":["TK","BLU"],"usage":"integration testing"}'::jsonb);

-- ---------------------------------------------------------------------
-- 5.4 Routing rules
-- ---------------------------------------------------------------------
INSERT INTO routing_rules (id, platform_id, vendor_id, match_type, pattern, priority, is_active, description) VALUES
('44444444-4444-4444-8444-000000000001', '33333333-3333-4333-8333-000000000001', NULL,
 'prefix', 'TK-',  100, TRUE, 'Prefix standar Teladan Kids: TK-YYYYMMDD-XXXXXX'),
('44444444-4444-4444-8444-000000000002', '33333333-3333-4333-8333-000000000002', NULL,
 'prefix', 'BLU-', 100, TRUE, 'Prefix standar Bisnis Level Up: BLU-YYYYMMDD-XXXXXX'),
('44444444-4444-4444-8444-000000000003', '33333333-3333-4333-8333-000000000001', NULL,
 'regex', '^TKD[0-9]{6,}$', 200, TRUE, 'Contoh regex: format donasi lama Teladan Kids tanpa tanda hubung');

-- ---------------------------------------------------------------------
-- 5.5 Skenario 1: TK-20261224-000101 - QRIS settlement - delivered 200 OK
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, payment_channel, gross_amount, paid_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000101', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 'TK-20261224-000101', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101',
 'PAID', 'PENDING', 'settlement', '200', 'accept',
 'qris', 'gopay', 150000.00, '2026-12-24 09:15:50+07', '66666666-6666-4666-8666-000000000101',
 1, 1, '{"product":"Kelas Coding Anak - Paket Bulanan"}'::jsonb);

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000101', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 '44444444-4444-4444-8444-000000000001', '55555555-5555-4555-8555-000000000101',
 'TK-20261224-000101', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101:settlement:200:accept', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 09:15:42","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0101","payment_type":"qris","order_id":"TK-20261224-000101","merchant_id":"G123456789","gross_amount":"150000.00","fraud_status":"accept","currency":"IDR","settlement_time":"2026-12-24 09:15:50","acquirer":"gopay"}'::jsonb,
 '103.208.23.10', 200, 42, 'processed', 'routed',
 '2026-12-24 09:15:51+07', '2026-12-24 09:15:51.3+07');

INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, completion_method, delivered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000101', 'eeeeeeee-eeee-4eee-8eee-000000000101',
 '55555555-5555-4555-8555-000000000101', '66666666-6666-4666-8666-000000000101',
 '33333333-3333-4333-8333-000000000001', 'payment.paid', 'PAID',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000101","event_type":"payment.paid","platform":{"code":"TK","domain":"teladankids.com"},"vendor":{"code":"midtrans","environment":"production","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101","status":"settlement"},"data":{"order_id":"TK-20261224-000101","status":"PAID","amount":"150000.00","currency":"IDR","payment_method":"qris","paid_at":"2026-12-24T09:15:50+07:00"}}'::jsonb,
 'https://teladankids.com/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 09:15:51+07', 200, 'webhook', '2026-12-24 09:15:52+07', '2026-12-24 09:15:51+07');

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, created_at
) VALUES
('88888888-8888-4888-8888-000000000101', '77777777-7777-4777-8777-000000000101', 1, 'worker',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000101","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"received":true}', 183, TRUE, '2026-12-24 09:15:52+07');

-- ---------------------------------------------------------------------
-- 5.6 Skenario 2: BLU-20261224-000201 - BCA VA pending -> settlement (+ duplikat)
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, payment_channel, gross_amount, paid_at, expires_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000201', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201',
 'PAID', 'PENDING', 'settlement', '200', NULL,
 'bank_transfer', 'bca', 499000.00, '2026-12-24 10:42:11+07', '2026-12-25 10:05:00+07',
 '66666666-6666-4666-8666-000000000202',
 2, 3, '{"product":"Membership Bisnis Level Up - 1 Tahun","va_number":"70012081234567890"}'::jsonb);

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
-- (a) pending
('66666666-6666-4666-8666-000000000201', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000201',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201', 'pending', '201', 'PENDING',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201:pending:201:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 10:05:12","transaction_status":"pending","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201","status_message":"midtrans payment notification","status_code":"201","signature_key":"contoh-signature-tidak-asli-0201","payment_type":"bank_transfer","order_id":"BLU-20261224-000201","merchant_id":"G123456789","gross_amount":"499000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012081234567890"}],"expiry_time":"2026-12-25 10:05:00"}'::jsonb,
 '103.208.23.11', 200, 38, 'processed', 'routed',
 '2026-12-24 10:05:13+07', '2026-12-24 10:05:13.2+07'),
-- (b) settlement
('66666666-6666-4666-8666-000000000202', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000201',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201:settlement:200:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 10:05:12","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0202","payment_type":"bank_transfer","order_id":"BLU-20261224-000201","merchant_id":"G123456789","gross_amount":"499000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012081234567890"}],"settlement_time":"2026-12-24 10:42:11"}'::jsonb,
 '103.208.23.11', 200, 45, 'processed', 'routed',
 '2026-12-24 10:42:12+07', '2026-12-24 10:42:12.3+07'),
-- (c) settlement dikirim ulang oleh Midtrans (duplikat, idempotent)
('66666666-6666-4666-8666-000000000203', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000201',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201:settlement:200:-', TRUE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 10:05:12","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0202","payment_type":"bank_transfer","order_id":"BLU-20261224-000201","merchant_id":"G123456789","gross_amount":"499000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012081234567890"}],"settlement_time":"2026-12-24 10:42:11"}'::jsonb,
 '103.208.23.12', 200, 31, 'duplicate', 'not_applicable',
 '2026-12-24 10:47:12+07', '2026-12-24 10:47:12.1+07');

-- BLU notify_pending = TRUE, sehingga event pending juga dikirim
INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, completion_method, delivered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000201', 'eeeeeeee-eeee-4eee-8eee-000000000201',
 '55555555-5555-4555-8555-000000000201', '66666666-6666-4666-8666-000000000201',
 '33333333-3333-4333-8333-000000000002', 'payment.pending', 'PENDING',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000201","event_type":"payment.pending","platform":{"code":"BLU","domain":"bisnislevelup.id"},"vendor":{"code":"midtrans","environment":"production","status":"pending"},"data":{"order_id":"BLU-20261224-000201","status":"PENDING","amount":"499000.00","currency":"IDR","payment_method":"bank_transfer","payment_channel":"bca"}}'::jsonb,
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 10:05:13+07', 200, 'webhook', '2026-12-24 10:05:14+07', '2026-12-24 10:05:13+07'),
('77777777-7777-4777-8777-000000000202', 'eeeeeeee-eeee-4eee-8eee-000000000202',
 '55555555-5555-4555-8555-000000000201', '66666666-6666-4666-8666-000000000202',
 '33333333-3333-4333-8333-000000000002', 'payment.paid', 'PAID',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000202","event_type":"payment.paid","platform":{"code":"BLU","domain":"bisnislevelup.id"},"vendor":{"code":"midtrans","environment":"production","status":"settlement"},"data":{"order_id":"BLU-20261224-000201","status":"PAID","previous_status":"PENDING","amount":"499000.00","currency":"IDR","payment_method":"bank_transfer","payment_channel":"bca","paid_at":"2026-12-24T10:42:11+07:00"}}'::jsonb,
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 10:42:12+07', 200, 'webhook', '2026-12-24 10:42:13+07', '2026-12-24 10:42:12+07');

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, created_at
) VALUES
('88888888-8888-4888-8888-000000000201', '77777777-7777-4777-8777-000000000201', 1, 'worker',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000201","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"ok":true}', 211, TRUE, '2026-12-24 10:05:14+07'),
('88888888-8888-4888-8888-000000000202', '77777777-7777-4777-8777-000000000202', 1, 'worker',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000202","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"ok":true}', 197, TRUE, '2026-12-24 10:42:13+07');

-- ---------------------------------------------------------------------
-- 5.7 Skenario 3: TK-20261224-000102 - GoPay settlement - 503 dua kali -> DLQ -> manual replay OK
--     max_attempts = 2 dipakai agar skenario DLQ ringkas; default produksi = 10
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, payment_channel, gross_amount, paid_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000102', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 'TK-20261224-000102', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102',
 'PAID', 'PENDING', 'settlement', '200', 'accept',
 'gopay', 'gopay', 75000.00, '2026-12-24 13:20:05+07', '66666666-6666-4666-8666-000000000102',
 1, 1, '{"product":"Kelas Menggambar Anak - Paket Satuan"}'::jsonb);

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000102', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 '44444444-4444-4444-8444-000000000001', '55555555-5555-4555-8555-000000000102',
 'TK-20261224-000102', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102:settlement:200:accept', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 13:19:58","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0102","payment_type":"gopay","order_id":"TK-20261224-000102","merchant_id":"G123456789","gross_amount":"75000.00","fraud_status":"accept","currency":"IDR","settlement_time":"2026-12-24 13:20:05"}'::jsonb,
 '103.208.23.10', 200, 40, 'processed', 'routed',
 '2026-12-24 13:20:06+07', '2026-12-24 13:20:06.3+07');

INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, last_error, completion_method, delivered_at, dead_lettered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000102', 'eeeeeeee-eeee-4eee-8eee-000000000102',
 '55555555-5555-4555-8555-000000000102', '66666666-6666-4666-8666-000000000102',
 '33333333-3333-4333-8333-000000000001', 'payment.paid', 'PAID',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000102","event_type":"payment.paid","platform":{"code":"TK","domain":"teladankids.com"},"vendor":{"code":"midtrans","environment":"production","status":"settlement"},"data":{"order_id":"TK-20261224-000102","status":"PAID","amount":"75000.00","currency":"IDR","payment_method":"gopay","paid_at":"2026-12-24T13:20:05+07:00"}}'::jsonb,
 'https://teladankids.com/api/webhooks/payment-orchestrator', 'delivered', 100, 3, 2,
 '2026-12-24 14:05:00+07', 200, NULL, 'manual_replay', '2026-12-24 14:05:01+07',
 '2026-12-24 13:20:37+07', '2026-12-24 13:20:06+07');

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, error_class, error_message, created_at
) VALUES
('88888888-8888-4888-8888-000000000102', '77777777-7777-4777-8777-000000000102', 1, 'worker',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000102","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 503, 'Service Unavailable', 842, FALSE, 'http_5xx', 'Platform returned 503', '2026-12-24 13:20:07+07'),
('88888888-8888-4888-8888-000000000103', '77777777-7777-4777-8777-000000000102', 2, 'worker',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000102","X-Orchestrator-Delivery-Attempt":"2"}'::jsonb,
 503, 'Service Unavailable', 911, FALSE, 'http_5xx', 'Platform returned 503; max_attempts reached -> DLQ', '2026-12-24 13:20:37+07'),
('88888888-8888-4888-8888-000000000104', '77777777-7777-4777-8777-000000000102', 3, 'manual_replay',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000102","X-Orchestrator-Delivery-Attempt":"3"}'::jsonb,
 200, '{"received":true}', 176, TRUE, NULL, NULL, '2026-12-24 14:05:01+07');

INSERT INTO replay_audit_logs (
    id, batch_id, action, actor_type, actor_id, reason,
    delivery_job_id, inbound_callback_id, payment_transaction_id, platform_id,
    previous_state, new_state, request_id, ip_address, created_at
) VALUES
('99999999-9999-4999-8999-000000000001', NULL, 'manual_replay', 'admin', 'irvan@lentera-sinergi.com',
 'Endpoint webhook Teladan Kids sudah pulih dari insiden 503; replay job DLQ TK-20261224-000102',
 '77777777-7777-4777-8777-000000000102', '66666666-6666-4666-8666-000000000102',
 '55555555-5555-4555-8555-000000000102', '33333333-3333-4333-8333-000000000001',
 '{"status":"dead","attempt_count":2,"last_http_status":503,"dead_lettered_at":"2026-12-24T13:20:37+07:00"}'::jsonb,
 '{"status":"pending","attempt_count":2,"reset_attempts":false,"next_retry_at":"2026-12-24T14:05:00+07:00"}'::jsonb,
 'req-admin-20261224-0001', '36.85.12.44', '2026-12-24 14:05:00+07');

-- ---------------------------------------------------------------------
-- 5.8 Skenario 4: BLU-20261224-000202 - BCA VA expire -> EXPIRED
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code,
    payment_method, payment_channel, gross_amount, expires_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000202', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 'BLU-20261224-000202', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202',
 'EXPIRED', 'PENDING', 'expire', '202',
 'bank_transfer', 'bca', 299000.00, '2026-12-24 11:30:00+07', '66666666-6666-4666-8666-000000000205',
 2, 2, '{"product":"Kelas Digital Marketing Bisnis Level Up"}'::jsonb);

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000204', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000202',
 'BLU-20261224-000202', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202', 'pending', '201', 'PENDING',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202:pending:201:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-23 11:30:00","transaction_status":"pending","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202","status_code":"201","signature_key":"contoh-signature-tidak-asli-0204","payment_type":"bank_transfer","order_id":"BLU-20261224-000202","merchant_id":"G123456789","gross_amount":"299000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012089876543210"}],"expiry_time":"2026-12-24 11:30:00"}'::jsonb,
 '103.208.23.11', 200, 36, 'processed', 'routed',
 '2026-12-23 11:30:01+07', '2026-12-23 11:30:01.2+07'),
('66666666-6666-4666-8666-000000000205', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000202',
 'BLU-20261224-000202', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202', 'expire', '202', 'EXPIRED',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202:expire:202:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-23 11:30:00","transaction_status":"expire","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202","status_message":"midtrans payment notification","status_code":"202","signature_key":"contoh-signature-tidak-asli-0205","payment_type":"bank_transfer","order_id":"BLU-20261224-000202","merchant_id":"G123456789","gross_amount":"299000.00","currency":"IDR"}'::jsonb,
 '103.208.23.11', 200, 39, 'processed', 'routed',
 '2026-12-24 11:30:04+07', '2026-12-24 11:30:04.2+07');

INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, completion_method, delivered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000205', 'eeeeeeee-eeee-4eee-8eee-000000000205',
 '55555555-5555-4555-8555-000000000202', '66666666-6666-4666-8666-000000000205',
 '33333333-3333-4333-8333-000000000002', 'payment.expired', 'EXPIRED',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000205","event_type":"payment.expired","platform":{"code":"BLU","domain":"bisnislevelup.id"},"vendor":{"code":"midtrans","environment":"production","status":"expire","status_code":"202"},"data":{"order_id":"BLU-20261224-000202","status":"EXPIRED","previous_status":"PENDING","amount":"299000.00","currency":"IDR","payment_method":"bank_transfer","payment_channel":"bca"}}'::jsonb,
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 11:30:04+07', 200, 'webhook', '2026-12-24 11:30:05+07', '2026-12-24 11:30:04+07');

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, created_at
) VALUES
('88888888-8888-4888-8888-000000000205', '77777777-7777-4777-8777-000000000205', 1, 'worker',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000205","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"ok":true}', 205, TRUE, '2026-12-24 11:30:05+07');

-- ---------------------------------------------------------------------
-- 5.9 Skenario 5: LEGACY-998877 - tidak cocok rule mana pun -> unrouted
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, gross_amount, paid_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000999', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', NULL,
 'LEGACY-998877', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999',
 'PAID', 'settlement', '200', 'accept',
 'qris', 125000.00, '2026-12-24 15:10:20+07', '66666666-6666-4666-8666-000000000999',
 1, 1, '{"note":"Order dibuat sebelum standarisasi prefix; menunggu override admin"}'::jsonb);

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000999', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', NULL, NULL,
 '55555555-5555-4555-8555-000000000999',
 'LEGACY-998877', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999:settlement:200:accept', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 15:10:12","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0999","payment_type":"qris","order_id":"LEGACY-998877","merchant_id":"G123456789","gross_amount":"125000.00","fraud_status":"accept","currency":"IDR","settlement_time":"2026-12-24 15:10:20","acquirer":"gopay"}'::jsonb,
 '103.208.23.12', 200, 41, 'processed', 'unrouted',
 '2026-12-24 15:10:21+07', '2026-12-24 15:10:21.3+07');

-- Tidak ada delivery_jobs untuk LEGACY-998877 sampai admin melakukan override routing.

COMMIT;
```

### 5.10 Ringkasan skenario seed

| # | order_id | Platform | Alur | Hasil akhir |
|---|---|---|---|---|
| 1 | `TK-20261224-000101` | Teladan Kids | QRIS `settlement` → `PAID` | 1 delivery, attempt 200 OK, `delivered` |
| 2 | `BLU-20261224-000201` | Bisnis Level Up | BCA VA `pending` → `settlement`, lalu `settlement` dikirim ulang (duplikat) | `PAID`; 2 job delivered; duplikat tercatat tanpa delivery baru |
| 3 | `TK-20261224-000102` | Teladan Kids | GoPay `settlement`, 503 dua kali (`max_attempts = 2`) → DLQ → manual replay | `delivered` via `manual_replay`, 3 attempts, 1 `replay_audit_logs` |
| 4 | `BLU-20261224-000202` | Bisnis Level Up | `pending` → `expire` | `EXPIRED`, event `payment.expired` delivered |
| 5 | `LEGACY-998877` | — | Tidak cocok prefix/regex | `routing_status = unrouted`, `platform_id` NULL, belum ada delivery |

### 5.11 Query verifikasi seed

```sql
SELECT pt.order_id,
       COALESCE(p.code, '-') AS platform,
       pt.normalized_status,
       ic.routing_status,
       dj.event_type,
       dj.status AS delivery_status,
       dj.attempt_count
FROM payment_transactions pt
LEFT JOIN platforms p ON p.id = pt.platform_id
LEFT JOIN inbound_callbacks ic ON ic.id = pt.last_inbound_callback_id
LEFT JOIN delivery_jobs dj ON dj.payment_transaction_id = pt.id
ORDER BY pt.order_id, dj.created_at;
```
