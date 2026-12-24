# PRD — Payment Gateway Callback Orchestrator

| Item | Detail |
|---|---|
| Nama sistem | Payment Gateway Callback Orchestrator (selanjutnya: **Orchestrator**) |
| Versi dokumen | 1.3 (Draft Konsep, diselaraskan dengan trd.md: Next.js App Router SSR dan ENV + secret_ref) |
| Tanggal | 24 Desember 2026 |
| Pemilik produk | Muhammad Irvan Adrian Ramdani |
| Platform awal | `teladankids.com` (kode `TK`), `bisnislevelup.id` (kode `BLU`) |
| Vendor PG awal | Midtrans (satu akun bersama, satu Server Key) |
| Dokumen terkait | [`erd.md`](./erd.md) |

---

## 1. Ringkasan Eksekutif & Latar Belakang Masalah

### 1.1 Latar belakang

Saat ini beberapa produk digital dikelola dalam satu ekosistem, dimulai dari **teladankids.com** dan **bisnislevelup.id**. Keduanya menerima pembayaran online melalui **satu akun Midtrans bersama** (satu Merchant ID dan satu Server Key). Masalahnya, pada satu akun Midtrans hanya bisa didaftarkan **satu Payment Notification URL**. Jika URL tersebut diarahkan ke salah satu platform, platform lain tidak akan pernah menerima notifikasi pembayaran.

Selain itu, ke depan hampir pasti akan ada:

- **Platform/tenant baru** di luar dua platform awal.
- **Vendor payment gateway lain** (Xendit, Duitku, Tripay, dsb.).
- **Lebih dari satu akun/credential** per vendor (sandbox vs production, atau akun terpisah per platform/badan usaha).

### 1.2 Masalah yang ingin diselesaikan

1. **Satu URL callback, banyak tujuan.** Dibutuhkan satu titik penerima callback yang bisa memetakan setiap notifikasi ke platform yang benar.
2. **Identifikasi sumber transaksi.** Karena akun Midtrans dipakai bersama, satu-satunya pembeda yang bisa diandalkan adalah `order_id`. Format `order_id` saat ini belum distandarkan, sehingga perlu standar prefix yang jelas.
3. **Keandalan pengiriman.** Platform tujuan bisa down atau lambat. Callback tidak boleh hilang, dan status "paid" harus tetap sampai ke platform meski ada gangguan.
4. **Callback duplikat & tidak berurutan.** Payment gateway mengirim ulang notifikasi (retry) dan urutan event tidak selalu terjamin (mis. `pending` datang setelah `settlement`).
5. **Keamanan.** Endpoint callback bersifat publik; setiap payload wajib diverifikasi keasliannya, dan notifikasi ke platform juga wajib ditandatangani.
6. **Kesiapan multi-vendor & multi-akun.** Menambah vendor atau akun baru tidak boleh mengubah core schema maupun core logic routing.

### 1.3 Solusi ringkas

Membangun **Orchestrator**: sebuah service terpusat yang menjadi satu-satunya URL callback yang didaftarkan ke payment gateway. Orchestrator akan:

1. Menerima callback di endpoint per vendor: `POST /v1/callbacks/{vendor_code}`.
2. Memverifikasi signature/token sesuai aturan vendor (via **Vendor Adapter**).
3. Menyimpan raw payload (append-only) lalu **langsung membalas 200 OK** secepat mungkin.
4. Menormalkan status vendor ke status internal (`PAID`, `PENDING`, `FAILED`, `EXPIRED`, `REFUNDED`, dst.).
5. Menentukan platform tujuan dari `order_id` melalui **Routing Engine** (exact > prefix > regex).
6. Mengirim **webhook bertanda tangan (HMAC)** secara asinkron ke platform tujuan, dengan retry exponential backoff + jitter, DLQ, dan opsi **manual replay / fallback** oleh admin.

---

## 2. Tujuan (Goals) & Batasan (Non-Goals)

### 2.1 Goals

| # | Tujuan | Ukuran keberhasilan |
|---|---|---|
| G1 | Satu URL callback untuk semua platform | Midtrans hanya perlu 1 Payment Notification URL |
| G2 | Routing akurat berbasis `order_id` | ≥ 99,9% callback valid ter-route otomatis; sisanya masuk antrean unrouted |
| G3 | Tidak ada callback yang hilang | Setiap callback valid tersimpan raw sebelum ACK; delivery dijamin *at-least-once* |
| G4 | Fast ACK | p95 waktu respons ke payment gateway < 300 ms |
| G5 | Idempoten | Callback duplikat tidak menghasilkan perubahan status atau delivery ganda |
| G6 | Hybrid delivery | Webhook otomatis + fallback (manual replay, pull status API, override routing) |
| G7 | Multi-vendor & multi-credential ready | Vendor/akun baru cukup menambah adapter + baris konfigurasi, tanpa migrasi core table |
| G8 | Audit trail lengkap | Setiap replay, override, dan fallback tercatat siapa, kapan, alasan, dan perubahan state |
| G9 | Panel Admin untuk monitoring & retry manual | Satu akun Admin/Owner dapat memantau status callback/delivery dan melakukan retry manual dari UI tanpa akses database |

### 2.2 Non-Goals (di luar cakupan versi awal)

- Orchestrator **tidak membuat transaksi** ke payment gateway (tidak memanggil Snap/Charge API). Pembuatan transaksi tetap dilakukan masing-masing platform.
- Orchestrator **bukan** sistem akuntansi/rekonsiliasi keuangan penuh; reconciliation di sini terbatas pada status pembayaran.
- Tidak menangani refund initiation, payout/disbursement, atau subscription billing pada fase awal (callback refund tetap diterima dan dinormalkan).
- Tidak menyediakan multi-role / RBAC. Panel Admin hanya memiliki **satu role** (`Admin`/`Owner`).
- Tidak mengubah logika bisnis internal platform (mis. aktivasi langganan); platform menerima event lalu memprosesnya sendiri.

---

## 3. Arsitektur Sistem & Alur Orkestrasi

### 3.1 Komponen

| Komponen | Tanggung jawab |
|---|---|
| **Inbound Callback API** | Endpoint publik `/v1/callbacks/{vendor_code}`, memilih adapter, verifikasi signature, simpan raw event, balas 200 |
| **Vendor Adapter** | Logika spesifik vendor: verifikasi signature, ekstraksi `order_id`, normalisasi status, pembentukan idempotency key |
| **Event Store** | `inbound_callbacks` (raw, append-only) dan `payment_transactions` (state kanonik per order) |
| **Routing Engine** | Menentukan platform tujuan dari `order_id` memakai `routing_rules` berprioritas |
| **Delivery Queue** | `delivery_jobs` sebagai antrean outbox untuk pengiriman ke platform |
| **Delivery Worker** | Mengambil job (`FOR UPDATE SKIP LOCKED`), menandatangani dan mengirim webhook, menjadwalkan retry, memindahkan ke DLQ |
| **Admin API** | Backend untuk Panel Admin: dashboard, replay single/batch, resolve unrouted, manual fallback, kelola platform, routing rules, vendor, credential, alert |
| **Panel Admin (Web UI)** | UI single-role (`Admin`/`Owner`) untuk monitoring dan retry manual; memanggil Admin API (lihat bagian 9) |
| **Status Pull API** | Endpoint agar platform bisa menarik status order sendiri (fallback) |
| **Reconciler (opsional terjadwal)** | Mengecek transaksi yang lama `PENDING` ke API status vendor (Get Status Midtrans) |

### 3.2 Diagram alur

```mermaid
flowchart TD
    PG["Payment Gateway<br/>(Midtrans)"] -->|"POST /v1/callbacks/midtrans"| IN["Inbound Callback API"]
    IN --> AD{"Vendor Adapter:<br/>verifikasi signature"}
    AD -->|"invalid"| REJ["Simpan raw event<br/>signature_valid = false"]
    REJ --> R401["401 Unauthorized"]
    AD -->|"valid"| RAW["Persist raw event<br/>inbound_callbacks"]
    RAW --> ACK["Fast 200 OK ACK<br/>(< 300 ms)"]
    RAW --> IDEM{"Idempotency check<br/>(idempotency_key)"}
    IDEM -->|"duplikat"| DUP["Tandai duplicate<br/>stop"]
    IDEM -->|"event baru"| NORM["Normalisasi status<br/>upsert payment_transactions"]
    NORM --> RT{"Routing Engine<br/>exact > prefix > regex"}
    RT -->|"tidak cocok"| UNR["Unrouted Queue<br/>routing_status = unrouted"]
    RT -->|"cocok"| ENQ["Enqueue delivery_jobs<br/>(outbox)"]
    UNR -->|"admin override routing"| ENQ
    ENQ --> WK["Async Delivery Worker<br/>FOR UPDATE SKIP LOCKED"]
    WK -->|"POST signed webhook"| TK["teladankids.com"]
    WK -->|"POST signed webhook"| BLU["bisnislevelup.id"]
    WK -->|"2xx"| OK["delivered"]
    WK -->|"gagal, masih ada sisa retry"| RETRY["retrying<br/>exponential backoff + jitter"]
    RETRY --> WK
    WK -->|"retry habis"| DLQ["DLQ<br/>status = dead + alert"]
    DLQ -->|"manual replay"| WK
    TK -.->|"fallback: pull status"| PULL["Status Pull API"]
    BLU -.->|"fallback: pull status"| PULL
    PULL -.-> NORM
```

### 3.3 Sequence diagram

```mermaid
sequenceDiagram
    autonumber
    participant PG as Midtrans
    participant API as Inbound Callback API
    participant ADP as Midtrans Adapter
    participant DB as PostgreSQL
    participant RT as Routing Engine
    participant WK as Delivery Worker
    participant PL as Platform Tujuan
    participant ADM as Admin

    PG->>API: POST /v1/callbacks/midtrans (JSON + signature_key)
    API->>ADP: verify(payload, credential)
    ADP-->>API: valid / invalid
    alt signature invalid
        API->>DB: INSERT inbound_callbacks (signature_valid = false)
        API-->>PG: 401 Unauthorized
    else signature valid
        API->>DB: INSERT inbound_callbacks (raw payload, headers)
        API-->>PG: 200 OK (fast ACK)
        API->>DB: Cek idempotency_key
        alt duplikat
            API->>DB: Tandai processing_status = duplicate
        else event baru
            API->>DB: Upsert payment_transactions (status ternormalisasi, monotonic)
            API->>RT: resolve(order_id)
            alt cocok rule
                RT-->>API: platform_id
                API->>DB: INSERT delivery_jobs (pending) bila event perlu dikirim
            else tidak cocok
                RT-->>API: unrouted
                API->>DB: routing_status = unrouted
                ADM->>API: POST /v1/admin/unrouted/{id}/resolve
                API->>DB: Set platform + INSERT delivery_jobs
            end
        end
    end

    loop polling
        WK->>DB: Claim job (FOR UPDATE SKIP LOCKED)
        WK->>PL: POST webhook + X-Orchestrator-Signature
        alt 2xx
            PL-->>WK: 200 OK
            WK->>DB: delivered + delivery_attempts
        else error / timeout
            PL-->>WK: 5xx / timeout
            WK->>DB: retrying + next_retry_at (backoff + jitter)
        end
        opt retry habis
            WK->>DB: status = dead (DLQ)
            ADM->>WK: POST /v1/admin/delivery-jobs/{id}/replay
            WK->>DB: Catat replay_audit_logs + requeue
        end
    end
```

### 3.4 Prinsip desain

- **Persist first, ACK fast.** Raw payload selalu disimpan sebelum 200 dikirim. Jika penyimpanan gagal, balas 5xx agar payment gateway melakukan retry.
- **Proses berat dilakukan asinkron.** Routing, normalisasi lanjutan, dan delivery tidak menahan respons ke payment gateway.
- **Transactional outbox.** Perubahan `payment_transactions` dan pembuatan `delivery_jobs` dilakukan dalam satu transaksi DB, sehingga tidak ada status yang berubah tanpa job delivery (atau sebaliknya).
- **At-least-once delivery.** Platform tujuan wajib idempoten berdasarkan `event_id` / `X-Orchestrator-Event-Id`.
- **Monotonic state.** Status final tidak boleh mundur ke status sebelumnya akibat event yang datang tidak berurutan (lihat 5.4).

---

## 4. Standardisasi Format `order_id` & Aturan Routing

### 4.1 Format standar

```
{PLATFORM_CODE}-{YYYYMMDD}-{UNIQUE}
```

| Segmen | Aturan | Contoh |
|---|---|---|
| `PLATFORM_CODE` | 2–8 karakter, huruf kapital/angka, unik per platform, terdaftar di `platforms.code` | `TK`, `BLU` |
| `YYYYMMDD` | Tanggal pembuatan order dalam WIB | `20261224` |
| `UNIQUE` | 6–20 karakter alfanumerik kapital (random/ULID pendek/sequence), unik per platform per hari | `000101`, `7KQ2MZ` |

Contoh:

- Teladan Kids: `TK-20261224-000101`
- Bisnis Level Up: `BLU-20261224-000201`

Regex validasi format standar:

```regex
^[A-Z0-9]{2,8}-[0-9]{8}-[A-Z0-9]{6,20}$
```

### 4.2 Batasan payment gateway

| Vendor | Batas panjang `order_id` | Karakter yang diizinkan |
|---|---|---|
| Midtrans | maks. 50 karakter | alfanumerik, `-`, `_`, `~`, `.` |
| Xendit (`external_id`) | maks. 64 karakter | bebas string |
| Duitku (`merchantOrderId`) | maks. 50 karakter | alfanumerik |

Karena itu Orchestrator memakai **batas terketat 50 karakter** dan charset `[A-Za-z0-9._~-]`. Format standar di atas untuk `BLU` hanya memakai ±20 karakter, sehingga masih ada ruang untuk suffix tambahan (mis. percobaan ulang pembayaran: `BLU-20261224-000201-R2`) tanpa melewati 50 karakter.

### 4.3 Aturan pembuatan `order_id`

1. Setiap platform **wajib** membuat `order_id` dengan prefix miliknya sendiri sebelum meminta pembayaran ke Midtrans.
2. `order_id` harus unik secara global (dijamin oleh kombinasi prefix + tanggal + unique).
3. Jika pembayaran diulang untuk order yang sama, platform boleh menambah suffix, tetapi **prefix tidak boleh berubah**.
4. Order lama (legacy) yang tidak mengikuti format akan jatuh ke **unrouted queue** dan diselesaikan admin, atau ditangani lewat routing rule khusus (exact/regex).

### 4.4 Aturan routing & prioritas matching

Routing dievaluasi dengan urutan **jenis rule** lebih dulu, lalu **priority** di dalam jenis yang sama:

| Urutan | `match_type` | Cara cocok | Contoh |
|---|---|---|---|
| 1 | `exact` | `order_id` sama persis dengan `pattern` (case-sensitive) | `LEGACY-998877` → Bisnis Level Up (override manual untuk order tertentu) |
| 2 | `prefix` | `order_id` diawali `pattern` | `TK-` → Teladan Kids, `BLU-` → Bisnis Level Up |
| 3 | `regex` | `order_id` cocok dengan regular expression | `^TKD[0-9]{6,}$` → Teladan Kids (format donasi lama) |
| 4 | — | Tidak ada rule yang cocok | Masuk **unrouted queue** |

Aturan tambahan:

- Hanya rule dengan `is_active = true` dan dalam masa berlaku (`valid_from`/`valid_until`) yang dievaluasi.
- Rule dapat dibatasi ke vendor tertentu (`vendor_id` terisi) atau berlaku untuk semua vendor (`vendor_id` NULL).
- Di dalam jenis rule yang sama, `priority` lebih kecil dievaluasi lebih dulu. Bila masih seri, prefix yang **lebih panjang** menang (lebih spesifik).
- Regex divalidasi saat disimpan dan harus *anchored* (`^`), untuk mencegah kecocokan yang tidak disengaja.
- Jika hasil routing tidak konsisten dengan platform yang sudah tercatat pada transaksi order tersebut, event ditandai `conflict` dan tidak dikirim otomatis; admin yang memutuskan.
- Hasil rule yang dipakai dicatat di `inbound_callbacks.routing_rule_id` untuk audit.

Contoh konfigurasi awal:

| match_type | pattern | platform | priority | status |
|---|---|---|---|---|
| prefix | `TK-` | Teladan Kids | 100 | aktif |
| prefix | `BLU-` | Bisnis Level Up | 100 | aktif |
| regex | `^TKD[0-9]{6,}$` | Teladan Kids | 200 | aktif (contoh kompatibilitas legacy) |

---

## 5. Desain Multi-Vendor Adapter

### 5.1 Kontrak adapter

Setiap vendor diimplementasikan sebagai adapter yang memenuhi kontrak berikut (pseudocode):

```ts
interface VendorAdapter {
  vendorCode: string; // "midtrans", "xendit", ...
  // Ambil kandidat credential (aktif) untuk vendor ini; untuk Midtrans cukup 1 per environment
  resolveCredential(req: InboundRequest, credentials: VendorCredential[]): VendorCredential | null;
  verifySignature(req: InboundRequest, credential: VendorCredential): boolean;
  extractOrderId(payload: unknown): string | null;
  buildIdempotencyKey(payload: unknown): string;
  normalize(payload: unknown): NormalizedEvent;
}

interface NormalizedEvent {
  orderId: string;
  vendorTransactionId: string | null;
  vendorStatus: string;          // status asli vendor
  vendorStatusCode?: string;
  normalizedStatus: NormalizedStatus;
  fraudStatus?: string | null;
  amount: string;                // NUMERIC(18,2) sebagai string
  currency: string;
  paymentMethod?: string;        // qris, bank_transfer, gopay, ...
  paymentChannel?: string;       // bca, bni, ...
  paidAt?: string | null;
  expiresAt?: string | null;
}
```

Core Orchestrator hanya bekerja dengan `NormalizedEvent`. Karena itu menambah vendor baru berarti:

1. Menulis adapter baru (kode).
2. Menambah baris di `payment_vendors` dan `vendor_credentials` (data).
3. Mendaftarkan `https://<orchestrator-domain>/v1/callbacks/{vendor_code}` di dashboard vendor tersebut.

**Tidak ada perubahan** pada tabel core, routing engine, delivery worker, maupun kontrak webhook ke platform.

### 5.2 Adapter Midtrans

**Verifikasi signature.** Midtrans mengirim `signature_key` di body notifikasi:

```
signature_key = SHA512(order_id + status_code + gross_amount + ServerKey)
```

- `gross_amount` dipakai persis seperti string pada payload (mis. `"150000.00"`).
- Perbandingan dilakukan dengan *constant-time compare*.
- `ServerKey` tidak disimpan plaintext; Orchestrator mengambilnya dari Vercel Environment Variables melalui pola `ENV + secret_ref` (`vendor_credentials.secret_ref` berisi `env://NAMA_ENV`, misalnya `env://MIDTRANS_PROD_SERVER_KEY`; lihat `erd.md` dan `trd.md` bagian 8.1).
- Karena saat ini hanya ada satu akun, adapter cukup mencoba credential aktif untuk environment terkait. Untuk multi-akun nanti, bila vendor mengirim identitas merchant (Midtrans: `merchant_id`), credential dipilih berdasarkan `vendor_credentials.merchant_identifier` lebih dulu; bila tidak ada, adapter mencoba semua credential aktif dan memilih yang signature-nya cocok.

**Idempotency key Midtrans.**

```
idempotency_key = "midtrans:" + transaction_id + ":" + transaction_status + ":" + status_code + ":" + coalesce(fraud_status, "-")
```

Notifikasi ulang dengan kombinasi yang sama dianggap duplikat. Perubahan `fraud_status` dari `challenge` ke `accept` menghasilkan key berbeda sehingga tetap diproses.

### 5.3 Matriks normalisasi status Midtrans

| `transaction_status` Midtrans | Kondisi tambahan | Status internal | Perlu dikirim ke platform? |
|---|---|---|---|
| `capture` | `fraud_status = accept` | `PAID` | Ya |
| `capture` | `fraud_status = challenge` | `PENDING` (menunggu review FDS) | Opsional |
| `capture` | `fraud_status = deny` | `FAILED` | Ya |
| `settlement` | — | `PAID` | Ya |
| `pending` | — | `PENDING` | Opsional (default: tidak) |
| `deny` | — | `FAILED` | Ya |
| `cancel` | — | `FAILED` (alasan: cancelled) | Ya |
| `expire` | — | `EXPIRED` | Ya |
| `failure` | — | `FAILED` | Ya |
| `refund` | — | `REFUNDED` | Ya |
| `partial_refund` | — | `PARTIALLY_REFUNDED` | Ya |
| `chargeback` | — | `CHARGEBACK` | Ya |
| `partial_chargeback` | — | `CHARGEBACK` | Ya |
| `authorize` | — | `PENDING` | Tidak |

Catatan:

- Sesuai kebutuhan, `deny`/`cancel` dipetakan ke `FAILED` dan `expire` ke `EXPIRED`. Status asli vendor tetap disimpan di `vendor_status` sehingga tidak ada informasi yang hilang.
- `partial_refund` dibedakan menjadi `PARTIALLY_REFUNDED` agar platform bisa menghitung sisa nilai; secara bisnis tetap termasuk keluarga *refund*.
- `fraud_status = challenge` **tidak boleh** membuat platform menandai order paid. Setelah Midtrans approve/deny via FDS, Midtrans mengirim notifikasi lanjutan.

### 5.4 Aturan transisi status (monotonic)

| Status saat ini | Boleh berubah ke |
|---|---|
| `PENDING` | `PAID`, `FAILED`, `EXPIRED`, `CANCELLED` |
| `PAID` | `REFUNDED`, `PARTIALLY_REFUNDED`, `CHARGEBACK` |
| `PARTIALLY_REFUNDED` | `PARTIALLY_REFUNDED`, `REFUNDED`, `CHARGEBACK` |
| `FAILED`, `EXPIRED`, `CANCELLED`, `REFUNDED`, `CHARGEBACK` | Tidak berubah otomatis (kecuali override admin) |

Event yang datang terlambat dan akan menurunkan status (mis. `pending` datang setelah `settlement`) tetap dicatat di `inbound_callbacks` dengan `processing_status = ignored`, tetapi tidak mengubah `payment_transactions` dan tidak membuat delivery job.

### 5.5 Menambahkan Xendit, Duitku, Tripay

| Aspek | Midtrans | Xendit | Duitku |
|---|---|---|---|
| Cara verifikasi | `signature_key` SHA512 di body | Header `x-callback-token` dibandingkan dengan callback verification token | `signature` MD5(`merchantCode + amount + merchantOrderId + apiKey`) pada form-urlencoded |
| Field `order_id` | `order_id` | `external_id` | `merchantOrderId` |
| Content-Type | JSON | JSON | `application/x-www-form-urlencoded` |
| Contoh mapping status | `settlement` → `PAID` | `PAID`/`SUCCEEDED` → `PAID`, `EXPIRED` → `EXPIRED` | `resultCode = 00` → `PAID`, `01` → `FAILED` |

Perbedaan format (JSON vs form-urlencoded), nama field, dan mekanisme signature ditangani sepenuhnya di adapter. Raw body tetap disimpan apa adanya: payload non-JSON disimpan sebagai `{"_raw": "...", "_content_type": "..."}` di kolom JSONB.

---

## 6. Mekanisme Pengiriman Hybrid

### 6.1 Primary: signed webhook ke platform

Orchestrator mengirim `POST` ke `platforms.webhook_url` dengan header:

| Header | Isi |
|---|---|
| `Content-Type` | `application/json` |
| `X-Orchestrator-Event-Id` | UUID `delivery_jobs.event_id`, stabil untuk semua retry dari job yang sama; dipakai platform untuk idempotency |
| `X-Orchestrator-Timestamp` | Unix timestamp (detik) saat request dikirim; berbeda tiap attempt |
| `X-Orchestrator-Signature` | `v1=` + hex HMAC-SHA256(secret platform, `timestamp + "." + raw_body`) |
| `X-Orchestrator-Delivery-Attempt` | Nomor attempt (1, 2, 3, ...) |
| `User-Agent` | `PaymentOrchestrator/1.0` |

Aturan verifikasi di sisi platform:

1. Hitung ulang HMAC dengan secret platform (`platforms.webhook_secret_ref`).
2. Tolak jika selisih `X-Orchestrator-Timestamp` dengan waktu server > 5 menit (anti-replay).
3. Tolak duplikat `X-Orchestrator-Event-Id` yang sudah pernah diproses, tetapi tetap balas 200.
4. Balas 2xx hanya setelah event diproses atau disimpan dengan aman. Timeout Orchestrator default 10 detik.

Rotasi secret: selama masa transisi, Orchestrator dapat mengirim dua signature (secret lama dan baru) dipisahkan koma, mis. `v1=<baru>,v1=<lama>`.

### 6.2 Retry schedule: exponential backoff + jitter

Rumus:

```
delay(n) = min(base * 2^(n-1), max_delay) * random(0.8, 1.2)   // n = nomor attempt yang gagal
```

Default: `base = 30 detik`, `max_delay = 6 jam`, `max_attempts = 10`.

| Attempt gagal ke- | Delay dasar sebelum retry berikutnya | Perkiraan waktu kumulatif |
|---|---|---|
| 1 | 30 detik | 30 detik |
| 2 | 1 menit | 1,5 menit |
| 3 | 2 menit | 3,5 menit |
| 4 | 4 menit | 7,5 menit |
| 5 | 8 menit | 15,5 menit |
| 6 | 16 menit | 31,5 menit |
| 7 | 32 menit | ±1 jam |
| 8 | 64 menit | ±2 jam |
| 9 | 128 menit | ±4 jam |
| 10 | — (masuk DLQ) | ±4 jam |

Klasifikasi respons:

| Respons platform | Tindakan |
|---|---|
| 2xx | `delivered` |
| 408, 425, 429, 5xx, timeout, koneksi gagal | Retry sesuai jadwal |
| 3xx | Dianggap gagal (redirect tidak diikuti) |
| 400, 401, 403, 404, 422 | Retry tetap dilakukan (bisa karena salah konfigurasi yang diperbaiki kemudian), tetapi langsung memicu alert |

`max_attempts` dapat dioverride per platform (`platforms.max_delivery_attempts`).

### 6.3 Dead Letter Queue (DLQ)

- Job yang gagal setelah `max_attempts` diubah menjadi `status = dead` dan `dead_lettered_at` diisi.
- DLQ bukan tabel terpisah; DLQ adalah subset `delivery_jobs` dengan `status = 'dead'`, diakses lewat partial index (lihat `erd.md`).
- Setiap job masuk DLQ memicu alert (email/Slack/Telegram) berisi `order_id`, platform, jumlah attempt, dan error terakhir.
- Job di DLQ hanya keluar melalui manual replay, pembatalan admin, atau penyelesaian manual (ditandai selesai karena platform sudah diperbarui lewat jalur lain).

### 6.4 Fallback & manual replay

| Workflow | Kapan dipakai | Langkah |
|---|---|---|
| **Replay single job** | Satu job di DLQ/gagal, platform sudah pulih | Admin memanggil `POST /v1/admin/delivery-jobs/{id}/replay` dengan alasan → job kembali `pending`, `next_retry_at = now()`, `event_id` tetap sama → worker mengirim ulang → tercatat di `replay_audit_logs` |
| **Replay batch** | Gangguan platform berkepanjangan, banyak job DLQ | Admin memanggil `POST /v1/admin/delivery-jobs/replay-batch` dengan filter (platform, rentang waktu, status) → semua job yang cocok di-requeue dalam satu batch → satu baris audit per job dengan `batch_id` yang sama |
| **Resolve unrouted** | `order_id` tidak cocok rule mana pun | Admin melihat daftar unrouted → `POST /v1/admin/unrouted/{callback_id}/resolve` dengan `platform_code` tujuan → callback & transaksi diberi platform, delivery job dibuat → audit `override_routing`. Opsional: buat rule `exact` agar order serupa berikutnya ter-route otomatis |
| **Manual fallback mark-paid** | Webhook platform tetap gagal, tetapi platform perlu segera diaktifkan / admin mengubah status langsung di platform | Admin memanggil `POST /v1/admin/transactions/{order_id}/fallback-mark-paid` → Orchestrator mencatat bahwa platform sudah ditandai paid secara manual, job terkait ditutup (`delivered` dengan `completion_method = manual_fallback`) → audit `fallback_mark_paid` |
| **Status pull oleh platform** | Platform tidak menerima webhook atau ingin verifikasi ulang | Platform memanggil `GET /v1/platforms/{platform_code}/transactions/{order_id}` → mendapat status kanonik terbaru |
| **Reconciler vendor** | Transaksi menggantung di `PENDING` terlalu lama (callback vendor tidak pernah datang) | Job terjadwal memanggil API Get Status vendor, lalu memproses hasilnya seperti callback (dicatat sebagai `source = reconciliation`) |

Semua aksi admin wajib menyertakan `reason` dan identitas aktor, serta dicatat di `replay_audit_logs`.

### 6.5 Pull / Status Reconciliation API

- **Untuk platform:** `GET /v1/platforms/{platform_code}/transactions/{order_id}`, autentikasi dengan API key platform + HMAC request. Platform hanya bisa melihat order miliknya.
- **Untuk admin:** `GET /v1/admin/transactions?platform=TK&status=PAID&delivery_status=dead` untuk rekonsiliasi: daftar order `PAID` yang delivery-nya belum `delivered`.
- Respons pull memakai skema data yang sama dengan payload webhook, sehingga platform bisa memakai satu handler untuk keduanya.

---

## 7. Kebutuhan Fungsional (FR) & Non-Fungsional (NFR)

### 7.1 Kebutuhan Fungsional

| ID | Kebutuhan | Prioritas |
|---|---|---|
| FR-01 | Menyediakan endpoint inbound `POST /v1/callbacks/{vendor_code}` per vendor | Must |
| FR-02 | Memverifikasi signature/token callback sesuai adapter vendor dan credential aktif | Must |
| FR-03 | Menyimpan setiap callback (termasuk yang signature-nya invalid) sebagai raw event append-only beserta headers dan IP sumber | Must |
| FR-04 | Membalas 200 OK ke payment gateway setelah raw event tersimpan | Must |
| FR-05 | Mendeteksi dan mengabaikan callback duplikat berdasarkan idempotency key | Must |
| FR-06 | Menormalkan status vendor ke status internal sesuai matriks | Must |
| FR-07 | Menerapkan aturan transisi status monotonic (status tidak mundur) | Must |
| FR-08 | Menentukan platform tujuan dari `order_id` dengan prioritas exact > prefix > regex | Must |
| FR-09 | Menampung callback yang tidak ter-route ke unrouted queue | Must |
| FR-10 | Membuat delivery job untuk event yang perlu dikirim ke platform | Must |
| FR-11 | Mengirim webhook bertanda tangan HMAC dengan header `X-Orchestrator-*` | Must |
| FR-12 | Melakukan retry dengan exponential backoff + jitter sampai batas `max_attempts` | Must |
| FR-13 | Memindahkan job yang gagal terus-menerus ke DLQ dan mengirim alert | Must |
| FR-14 | Mencatat setiap attempt pengiriman (request, response, durasi) | Must |
| FR-15 | Admin dapat melakukan replay single maupun batch | Must |
| FR-16 | Admin dapat me-resolve unrouted callback dengan override platform | Must |
| FR-17 | Admin dapat mencatat manual fallback mark-paid (dari Retry Center: Manual Fallback / Mark Resolved) | Must (Phase 1) |
| FR-18 | Platform dapat menarik status order melalui Status Pull API | Should |
| FR-19 | Semua aksi manual tercatat di audit log | Must |
| FR-20 | Mengelola vendor, credential, platform, dan routing rules melalui Admin API dan Panel Admin | Should (Phase 2) |
| FR-21 | Reconciler terjadwal untuk transaksi `PENDING` yang menggantung | Could |
| FR-22 | Mendukung beberapa credential per vendor (sandbox/production, per platform) | Should (Phase 2) |
| FR-23 | Menyediakan Panel Admin web dengan **satu role** (`Admin`/`Owner`) dan login sederhana yang aman | Must (Phase 1) |
| FR-24 | Dashboard Monitoring: KPI callback hari ini, delivery success rate, antrean retry/DLQ, jumlah unrouted, breakdown per platform, health endpoint tiap platform | Must (Phase 1) |
| FR-25 | Retry Center: daftar job gagal/`retrying`/DLQ, detail HTTP status & response body terakhir, aksi Retry Now dan Bulk Retry | Must (Phase 1) |
| FR-26 | Manual Fallback / Mark Resolved dari Retry Center dengan alasan wajib | Must (Phase 1) |
| FR-27 | Halaman Unrouted Orders: Assign Platform & Dispatch, opsional membuat routing rule baru dari prefix `order_id` | Must (Phase 1) |
| FR-28 | Halaman Transactions & Callbacks: filter platform/vendor/status/tanggal, search `order_id`, detail raw payload, status signature, timeline delivery attempts | Should (Phase 1 dasar, Phase 2 lengkap) |
| FR-29 | Halaman Platforms & Routing Rules: kelola platform, webhook URL, test ping, rotasi HMAC secret, toggle `notify_pending`, prioritas rule, Live Order ID Routing Tester | Should (Phase 2) |
| FR-30 | Halaman Payment Vendors & Credentials: salin Callback URL per vendor, kelola referensi credential sandbox/production | Should (Phase 2) |
| FR-31 | Halaman Audit & Replay Logs dengan waktu WIB, aktor, alasan, dan hasil | Must (Phase 1, tampilan dasar) |
| FR-32 | Halaman Settings & Alerting: ganti password, 2FA, konfigurasi alert Telegram/WhatsApp/Email | Should (Phase 2) |

### 7.2 Kebutuhan Non-Fungsional

| ID | Aspek | Kebutuhan |
|---|---|---|
| NFR-01 | Performa | p95 waktu ACK inbound < 300 ms; p99 < 800 ms |
| NFR-02 | Latensi delivery | p95 waktu dari callback diterima sampai webhook pertama terkirim < 5 detik dalam kondisi normal |
| NFR-03 | Idempotency | Inbound idempoten (unique partial index) dan outbound idempoten (`event_id` stabil) |
| NFR-04 | Durability | Tidak ada ACK 200 tanpa raw event tersimpan; outbox transaksional |
| NFR-05 | Availability | Target 99,9%; worker dapat berjalan multi-instance tanpa dobel proses (`SKIP LOCKED`) |
| NFR-06 | Keamanan inbound | Verifikasi signature vendor, constant-time compare, optional IP allowlist vendor, rate limiting |
| NFR-07 | Keamanan outbound | HMAC-SHA256, timestamp anti-replay, HTTPS wajib |
| NFR-08 | Pengelolaan secret | Server Key/secret disimpan di Vercel Environment Variables; database hanya menyimpan referensi `secret_ref` berformat `env://NAMA_ENV` (pola `ENV + secret_ref`), tidak pernah nilai plaintext |
| NFR-09 | Admin API & Panel Admin | Satu akun Admin/Owner (tanpa multi-role RBAC); session cookie `HttpOnly`, `Secure`, `SameSite`; password di-hash dengan Argon2id; 2FA TOTP opsional namun direkomendasikan; rate limit & lockout login; CSRF protection; semua endpoint hanya via HTTPS |
| NFR-10 | Audit trail | Log immutable untuk replay, override, fallback; retensi minimal 1 tahun |
| NFR-11 | Observability | Structured logging dengan `correlation_id`, metrik (jumlah callback, rasio invalid signature, delivery success rate, ukuran DLQ, jumlah unrouted), tracing |
| NFR-12 | Alerting | Alert bila: DLQ > 0, unrouted > 0 selama > 15 menit, lonjakan signature invalid, delivery success rate < 95% dalam 10 menit |
| NFR-13 | Skalabilitas | Mendukung pertumbuhan volume dengan partitioning bulanan pada tabel log (lihat `erd.md`) |
| NFR-14 | Privasi | Data pelanggan di payload (email, telepon) disimpan seadanya untuk audit, akses dibatasi, dan dapat dimasking di tampilan admin |

---

## 8. Kontrak API Ringkas

> **Implementasi (lihat `trd.md`):** endpoint publik `POST /v1/callbacks/{vendor_code}` di-rewrite ke `app/api/callbacks/[vendor_code]/route.ts` melalui `rewrites` di `next.config.ts`. Endpoint Admin API dipetakan ke route per model `app/api/{model}/route.ts` (misalnya `/api/delivery-jobs`, `/api/delivery-jobs/{id}/retry`, `/api/unrouted/{id}/resolve`), dengan pemetaan lengkap di `trd.md` bagian 5.3.

### 8.1 Inbound callback dari payment gateway

```
POST /v1/callbacks/{vendor_code}
Content-Type: application/json
```

Contoh payload Midtrans (QRIS settlement):

```json
{
  "transaction_time": "2026-12-24 09:15:42",
  "transaction_status": "settlement",
  "transaction_id": "7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3301",
  "status_message": "midtrans payment notification",
  "status_code": "200",
  "signature_key": "<sha512 hex>",
  "payment_type": "qris",
  "order_id": "TK-20261224-000101",
  "merchant_id": "G123456789",
  "gross_amount": "150000.00",
  "fraud_status": "accept",
  "currency": "IDR",
  "settlement_time": "2026-12-24 09:15:50",
  "acquirer": "gopay"
}
```

Respons:

| Kondisi | HTTP | Body |
|---|---|---|
| Diterima & tersimpan (termasuk duplikat) | 200 | `{"status":"ok"}` |
| Signature invalid | 401 | `{"status":"invalid_signature"}` |
| `vendor_code` tidak dikenal/nonaktif | 404 | `{"status":"unknown_vendor"}` |
| Payload tidak bisa diparsing | 400 | `{"status":"bad_request"}` |
| Gagal menyimpan (DB error) | 503 | `{"status":"unavailable"}` (gateway akan retry) |

### 8.2 Outbound webhook ternormalisasi ke platform

```
POST {platforms.webhook_url}
X-Orchestrator-Event-Id: 0190c3d2-7a41-7c2e-9f31-000000000101
X-Orchestrator-Timestamp: 1798078552
X-Orchestrator-Signature: v1=5f2c...e91a
X-Orchestrator-Delivery-Attempt: 1
```

```json
{
  "event_id": "0190c3d2-7a41-7c2e-9f31-000000000101",
  "event_type": "payment.paid",
  "occurred_at": "2026-12-24T09:15:50+07:00",
  "sent_at": "2026-12-24T09:15:52+07:00",
  "platform": {
    "code": "TK",
    "domain": "teladankids.com"
  },
  "vendor": {
    "code": "midtrans",
    "environment": "production",
    "transaction_id": "7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3301",
    "status": "settlement",
    "status_code": "200",
    "fraud_status": "accept"
  },
  "data": {
    "order_id": "TK-20261224-000101",
    "status": "PAID",
    "previous_status": "PENDING",
    "amount": "150000.00",
    "currency": "IDR",
    "payment_method": "qris",
    "payment_channel": "gopay",
    "paid_at": "2026-12-24T09:15:50+07:00"
  }
}
```

Nilai `event_type`: `payment.paid`, `payment.pending`, `payment.failed`, `payment.expired`, `payment.refunded`, `payment.partially_refunded`, `payment.chargeback`.

### 8.3 Status Pull API (platform)

```
GET /v1/platforms/{platform_code}/transactions/{order_id}
Authorization: Bearer <platform_api_key>
X-Platform-Timestamp: 1798078600
X-Platform-Signature: v1=<hmac>
```

Respons 200:

```json
{
  "order_id": "BLU-20261224-000201",
  "platform": "BLU",
  "status": "PAID",
  "amount": "499000.00",
  "currency": "IDR",
  "payment_method": "bank_transfer",
  "payment_channel": "bca",
  "paid_at": "2026-12-24T10:42:11+07:00",
  "delivery": {
    "status": "delivered",
    "delivered_at": "2026-12-24T10:42:13+07:00"
  },
  "updated_at": "2026-12-24T10:42:13+07:00"
}
```

### 8.4 Admin API

| Method & Path | Fungsi |
|---|---|
| `GET /v1/admin/delivery-jobs?status=dead&platform=TK` | Daftar job DLQ |
| `POST /v1/admin/delivery-jobs/{id}/replay` | Replay satu job |
| `POST /v1/admin/delivery-jobs/replay-batch` | Replay banyak job berdasarkan filter |
| `GET /v1/admin/unrouted` | Daftar callback unrouted |
| `POST /v1/admin/unrouted/{callback_id}/resolve` | Override routing unrouted |
| `POST /v1/admin/transactions/{order_id}/fallback-mark-paid` | Catat fallback manual |
| `GET /v1/admin/transactions` | Rekonsiliasi status & delivery |
| `GET/POST/PATCH /v1/admin/routing-rules` | Kelola routing rules |
| `GET /v1/admin/audit-logs` | Lihat audit log |
| `POST /v1/admin/auth/login`, `POST /v1/admin/auth/logout`, `GET /v1/admin/auth/me` | Login/logout/sesi akun Admin tunggal |
| `POST /v1/admin/auth/change-password`, `POST /v1/admin/auth/2fa/*` | Ganti password dan kelola 2FA |
| `GET /v1/admin/dashboard/summary?date=2026-12-24` | KPI dashboard + breakdown per platform |
| `GET /v1/admin/platforms/health` | Health status endpoint webhook tiap platform |
| `GET /v1/admin/delivery-jobs?status=retrying,dead&platform=TK` | Daftar Retry Center |
| `GET /v1/admin/delivery-jobs/{id}` | Detail job + daftar `delivery_attempts` |
| `POST /v1/admin/delivery-jobs/{id}/retry-now` | Alias UI untuk replay satu job (`.../replay`) |
| `POST /v1/admin/delivery-jobs/{id}/resolve-fallback` | Manual Fallback / Mark Resolved (alasan wajib) |
| `GET /v1/admin/callbacks`, `GET /v1/admin/callbacks/{id}` | Daftar & detail raw callback |
| `GET/POST/PATCH /v1/admin/platforms` | Kelola platform |
| `POST /v1/admin/platforms/{id}/test-ping` | Test ping endpoint webhook platform |
| `POST /v1/admin/platforms/{id}/rotate-secret` | Rotasi HMAC secret webhook platform |
| `POST /v1/admin/routing-rules/test` | Live Order ID Routing Tester (dry-run, tidak menyimpan apa pun) |
| `GET/POST/PATCH /v1/admin/vendors`, `GET/POST/PATCH /v1/admin/vendor-credentials` | Kelola vendor & referensi credential |
| `GET/PATCH /v1/admin/settings/alerts`, `POST /v1/admin/settings/alerts/test` | Konfigurasi & uji kirim alert |

Contoh replay single:

```json
POST /v1/admin/delivery-jobs/0d3e.../replay
{
  "reason": "Endpoint webhook Teladan Kids sudah pulih setelah insiden 503",
  "reset_attempts": true
}
```

```json
{
  "delivery_job_id": "0d3e...",
  "status": "pending",
  "next_retry_at": "2026-12-24T14:05:00+07:00",
  "audit_log_id": "0a9f..."
}
```

Contoh replay batch:

```json
POST /v1/admin/delivery-jobs/replay-batch
{
  "filter": {
    "platform_code": "TK",
    "status": "dead",
    "created_from": "2026-12-24T00:00:00+07:00",
    "created_to": "2026-12-24T23:59:59+07:00"
  },
  "reason": "Replay massal setelah perbaikan endpoint"
}
```

Contoh resolve unrouted (Assign Platform & Dispatch):

```json
POST /v1/admin/unrouted/0c5b.../resolve
{
  "platform_code": "BLU",
  "reason": "Order legacy Bisnis Level Up sebelum standarisasi prefix",
  "create_exact_rule": true
}
```

---

## 9. Spesifikasi Admin Panel

### 9.1 Tujuan

Panel Admin adalah UI web khusus agar pemilik sistem dapat **memantau** aliran callback dan **melakukan retry manual** untuk delivery yang gagal, tanpa perlu mengakses database atau memanggil API secara manual. Panel Admin hanya menjadi antarmuka di atas **Admin API** (bagian 8.4); seluruh logika bisnis, validasi, dan audit tetap berada di backend.

### 9.2 Role & akses

| Aspek | Ketentuan |
|---|---|
| Jumlah role | **Satu**: `Admin` / `Owner`. Tidak ada role lain, tidak ada RBAC multi-role. |
| Jumlah akun | Satu akun admin. Bila kelak perlu akun cadangan, akun tersebut tetap memakai role yang sama. |
| Login | Email + password (hash Argon2id), session cookie `HttpOnly` + `Secure` + `SameSite=Lax`, session timeout idle (mis. 8 jam). |
| Proteksi login | Rate limit per IP, lockout sementara setelah beberapa kali gagal, pencatatan login berhasil/gagal. |
| 2FA | TOTP (Google Authenticator/Authy), opsional namun direkomendasikan; dapat diwajibkan sejak Phase 1 bila diinginkan. |
| Otorisasi | Semua endpoint Admin API hanya untuk session admin yang valid; tidak ada pembedaan hak akses di dalam panel. |
| Audit | Setiap aksi yang mengubah state (retry, bulk retry, fallback, assign unrouted, ubah rule/platform/credential) tercatat di `replay_audit_logs` dengan `actor_type = 'admin'`. |

### 9.3 Sitemap / Menu

```mermaid
flowchart LR
    L["Login<br/>(Admin tunggal)"] --> D["1. Dashboard Monitoring"]
    L --> R["2. Failed & DLQ Queue<br/>(Retry Center)"]
    L --> U["3. Unrouted Orders"]
    L --> T["4. Transactions & Callbacks"]
    L --> P["5. Platforms & Routing Rules"]
    L --> V["6. Payment Vendors & Credentials"]
    L --> A["7. Audit & Replay Logs"]
    L --> S["8. Settings & Alerting"]
    D --> R
    D --> U
    R --> A
    U --> A
```

| # | Menu | Route UI | Tujuan utama | Fase |
|---|---|---|---|---|
| 1 | Dashboard Monitoring | `/admin` | Gambaran kesehatan sistem hari ini | Phase 1 |
| 2 | Failed & DLQ Queue (Retry Center) | `/admin/retry-center` | Retry manual job gagal/DLQ | Phase 1 |
| 3 | Unrouted Orders | `/admin/unrouted` | Menetapkan platform untuk `order_id` yang tidak ter-route | Phase 1 |
| 4 | Transactions & Callbacks | `/admin/transactions` | Telusuri transaksi & raw callback | Phase 1 dasar, Phase 2 lengkap |
| 5 | Platforms & Routing Rules | `/admin/platforms` | Kelola platform tujuan & aturan routing | Phase 2 |
| 6 | Payment Vendors & Credentials | `/admin/vendors` | Kelola vendor PG & referensi credential | Phase 2 |
| 7 | Audit & Replay Logs | `/admin/audit` | Riwayat aksi manual | Phase 1 dasar, Phase 2 lengkap |
| 8 | Settings & Alerting | `/admin/settings` | Akun admin & konfigurasi alert | Phase 2 |

Navigasi samping menampilkan badge jumlah pada menu **Retry Center** (jumlah DLQ) dan **Unrouted Orders** (jumlah unrouted) agar masalah langsung terlihat.

### 9.4 Detail tiap menu

#### 9.4.1 Dashboard Monitoring

**KPI cards**

| KPI | Sumber data | Catatan |
|---|---|---|
| Total callback hari ini | `inbound_callbacks.received_at` (WIB) | Termasuk duplikat & invalid; tampilkan rincian valid/duplikat/invalid |
| Delivery success rate | `delivery_jobs` yang dibuat hari ini | `delivered` / total job; target ≥ 99% |
| Antrean retry / DLQ | `delivery_jobs.status = 'retrying'` / `status = 'dead'` | DLQ diberi penanda bila > 0 |
| Unrouted count | `inbound_callbacks.routing_status = 'unrouted'` | Klik menuju menu Unrouted Orders |

**Breakdown per platform** (`teladankids.com` dan `bisnislevelup.id`): jumlah callback, jumlah `PAID`, delivery terkirim, retrying, DLQ, dan success rate per platform.

**Health status endpoint tiap platform**: hasil ping/riwayat delivery terakhir ke webhook platform, ditampilkan sebagai status (Sehat / Terganggu / Down), waktu cek terakhir, dan HTTP status terakhir.

Komponen tambahan: grafik callback per jam per platform, daftar singkat "Perlu tindakan" (DLQ & unrouted terbaru) dengan tombol menuju Retry Center / Unrouted Orders.

Endpoint: `GET /v1/admin/dashboard/summary`, `GET /v1/admin/platforms/health`.

#### 9.4.2 Failed & DLQ Queue (Retry Center)

**Daftar** job dengan status `retrying`, `dead` (DLQ), serta job `pending` yang tertunda lama.

| Kolom | Keterangan |
|---|---|
| `order_id` | Order terkait |
| Platform | `TK` / `BLU` |
| Event | `payment.paid`, `payment.expired`, dst. |
| Status job | `retrying` / `dead` (DLQ) |
| Attempt | `attempt_count` / `max_attempts` |
| HTTP terakhir | `last_http_status` (mis. 503, timeout) |
| Error terakhir | `last_error` |
| Retry berikutnya | `next_retry_at` (WIB) |
| Aksi | Retry Now, Detail, Mark Fallback |

Filter: platform, status job, rentang tanggal, pencarian `order_id`.

**Detail job**: payload yang dikirim, target URL, dan timeline `delivery_attempts` (nomor attempt, waktu WIB, trigger `worker`/`manual_replay`, HTTP status, durasi, response body).

**Aksi**

| Aksi | Perilaku | Audit |
|---|---|---|
| **Retry Now** | Job dikembalikan ke `pending`, `next_retry_at = now()`, `event_id` tetap sama; alasan wajib | `manual_replay` |
| **Bulk Retry** | Pilih beberapa job (checkbox) atau semua hasil filter → requeue sekaligus; satu alasan untuk seluruh batch | `batch_replay` dengan `batch_id` sama |
| **Manual Fallback / Mark Resolved** | Menandai job selesai karena platform sudah diperbarui lewat jalur lain (`delivered`, `completion_method = manual_fallback`); alasan wajib | `fallback_mark_paid` |

Semua aksi menampilkan dialog konfirmasi berisi ringkasan job dan kolom alasan wajib (tidak boleh kosong). Setelah aksi, status baris langsung diperbarui.

Endpoint: `GET /v1/admin/delivery-jobs`, `GET /v1/admin/delivery-jobs/{id}`, `POST /v1/admin/delivery-jobs/{id}/replay`, `POST /v1/admin/delivery-jobs/replay-batch`, `POST /v1/admin/delivery-jobs/{id}/resolve-fallback`.

#### 9.4.3 Unrouted Orders

Daftar callback dengan `routing_status = 'unrouted'`, misalnya `LEGACY-998877`.

| Kolom | Keterangan |
|---|---|
| `order_id` | Order yang tidak cocok rule mana pun |
| Vendor | Mis. `midtrans` |
| Status | Status ternormalisasi (mis. `PAID`) |
| Nominal | `gross_amount` |
| Diterima | Waktu WIB |
| Umur | Lama menunggu sejak diterima |

**Aksi Assign Platform & Dispatch**:

1. Admin memilih platform tujuan (`teladankids.com` atau `bisnislevelup.id`).
2. Admin mengisi alasan wajib.
3. Opsional: centang **Buat routing rule baru dari prefix** (default jenis `exact` untuk `order_id` tersebut, atau `prefix` bila admin menentukan prefix, mis. `LEGACY-`).
4. Sistem menetapkan platform pada callback & transaksi, membuat delivery job, lalu mencatat audit `override_routing`.

Endpoint: `GET /v1/admin/unrouted`, `POST /v1/admin/unrouted/{callback_id}/resolve`.

#### 9.4.4 Transactions & Callbacks

- Dua tab: **Transaksi** (`payment_transactions`) dan **Raw Callbacks** (`inbound_callbacks`).
- Filter: platform, vendor, status ternormalisasi, status delivery, rentang tanggal; search `order_id` (exact maupun prefix, didukung index `varchar_pattern_ops`).
- **Detail view**:
  - Status ternormalisasi, status vendor, nominal, metode pembayaran, waktu paid.
  - Raw payload Midtrans (JSON) dan headers (header sensitif dimasking).
  - Status verifikasi signature SHA512 (`signature_valid`), credential yang dipakai, IP sumber.
  - Penanda duplikat/ignored.
  - Timeline delivery attempts untuk semua job transaksi tersebut.
- Export CSV (Phase 2).

Endpoint: `GET /v1/admin/transactions`, `GET /v1/admin/callbacks`, `GET /v1/admin/callbacks/{id}`.

#### 9.4.5 Platforms & Routing Rules

**Platforms**

- Daftar `teladankids.com` (`TK`) dan `bisnislevelup.id` (`BLU`); tambah platform baru (kode prefix, nama, domain).
- Edit webhook URL (wajib HTTPS).
- **Test ping**: kirim request uji bertanda tangan (event `ping`) dan tampilkan HTTP status + durasi.
- **Rotate HMAC secret**: buat/daftarkan secret baru; secret lama tetap diterima selama masa transisi.
- Toggle `notify_pending` per platform.
- Atur `delivery_timeout_ms` dan `max_delivery_attempts`.

**Routing Rules**

- Tabel rule: jenis (`exact`/`prefix`/`regex`), pattern, platform tujuan, priority, status aktif.
- Atur urutan prioritas, aktif/nonaktifkan rule.
- Validasi: prefix sesuai charset, regex harus diawali `^`.

**Live Order ID Routing Tester**

- Admin mengetik `order_id` (mis. `TK-20261225-000999`).
- Sistem menjalankan routing resolver secara dry-run dan langsung menampilkan platform tujuan, rule yang cocok, jenis rule, serta urutan rule yang dievaluasi.
- Bila tidak ada rule cocok, ditampilkan "Unrouted".

Endpoint: `GET/POST/PATCH /v1/admin/platforms`, `POST /v1/admin/platforms/{id}/test-ping`, `POST /v1/admin/platforms/{id}/rotate-secret`, `GET/POST/PATCH /v1/admin/routing-rules`, `POST /v1/admin/routing-rules/test`.

#### 9.4.6 Payment Vendors & Credentials

- Daftar vendor: Midtrans (aktif), Xendit (siap/nonaktif), serta slot untuk Duitku dan Tripay.
- **Copy Callback URL** per vendor, mis. `https://<orchestrator-domain>/v1/callbacks/midtrans`, untuk didaftarkan di dashboard vendor.
- Kelola referensi credential sandbox/production Midtrans (`secret_ref`), status aktif, default, dan fingerprint. **Nilai Server Key tidak pernah ditampilkan atau disimpan di UI.**
- Aktif/nonaktifkan vendor.

Endpoint: `GET/POST/PATCH /v1/admin/vendors`, `GET/POST/PATCH /v1/admin/vendor-credentials`.

#### 9.4.7 Audit & Replay Logs

- Riwayat semua aksi manual: retry single, bulk retry, resolve unrouted, fallback/mark resolved, perubahan konfigurasi.
- Kolom: waktu (**WIB**), aksi, aktor, `order_id`/job terkait, platform, alasan, perubahan state (`previous_state` → `new_state`), dan hasil (berhasil/gagal).
- Filter: aksi, platform, rentang tanggal, `batch_id`.
- Read-only; tidak ada aksi hapus/ubah.

Endpoint: `GET /v1/admin/audit-logs`.

#### 9.4.8 Settings & Alerting

- **Akun admin tunggal**: lihat email akun, ganti password (wajib password lama), aktif/nonaktifkan 2FA, lihat sesi aktif dan logout semua sesi.
- **Alerting**: konfigurasi kanal Telegram, WhatsApp, dan Email; pilih kondisi pemicu (DLQ > 0, unrouted > 0 selama > 15 menit, lonjakan signature invalid, delivery success rate < 95%); tombol kirim alert uji.
- Pengaturan retry default (opsional): `base delay`, `max_delay`, `max_attempts`.

Endpoint: `POST /v1/admin/auth/change-password`, `POST /v1/admin/auth/2fa/*`, `GET/PATCH /v1/admin/settings/alerts`, `POST /v1/admin/settings/alerts/test`.

### 9.5 Kebutuhan teknis Panel Admin

| Aspek | Ketentuan |
|---|---|
| Arsitektur | Next.js App Router SSR only (bukan SPA; file HTML/JSX hanya referensi desain, sesuai trd.md); halaman memanggil Admin API / service layer dan tidak mengakses database langsung |
| Refresh data | Dashboard auto-refresh berkala (mis. tiap 30 detik) atau manual |
| Keamanan | HTTPS, CSRF token untuk aksi ubah state, CSP, tidak menampilkan secret |
| UX aksi manual | Konfirmasi + alasan wajib untuk Retry Now, Bulk Retry, Mark Fallback, Assign & Dispatch |
| Waktu | Semua waktu ditampilkan dalam WIB |
| Responsif | Mobile-first: nyaman di ponsel, tablet, dan desktop (lihat 9.6) |
| Masking | Data pelanggan pada raw payload dapat dimasking di tampilan |

### 9.6 Standar UI/UX & Komponen (`shadcn/ui`)

#### 9.6.1 Design language

| Aspek | Ketentuan |
|---|---|
| Gaya visual | Bersih, kontras tinggi, minimalis, netral **zinc/slate** ala `shadcn/ui` |
| Stack UI | `shadcn/ui` di atas **Tailwind CSS**, ikon **Lucide** |
| Tema | Mendukung **light mode** dan **dark mode** (mengikuti preferensi sistem, dengan toggle manual); token warna memakai CSS variables shadcn (`--background`, `--foreground`, `--muted`, `--border`, `--destructive`, dst.) |
| Warna status | Hanya untuk status: hijau = terkirim/sehat, kuning = retrying/perhatian, merah = DLQ/gagal; selain itu netral |
| Tipografi | Sans-serif sistem/Inter untuk teks, monospace untuk `order_id`, payload JSON, dan URL |
| Responsif | **Mobile-first**: nyaman dipakai dari ponsel (aksi retry 1–2 tap), lalu melebar ke tablet dan desktop |
| Aksesibilitas | Fokus keyboard terlihat, label pada semua kontrol, kontras WCAG AA, dialog dapat ditutup dengan `Esc` |

#### 9.6.2 Pemetaan komponen `shadcn/ui` ke workflow

| Area | Komponen `shadcn/ui` | Penggunaan |
|---|---|---|
| Navigasi | `Sidebar` (desktop, collapsible) + `Sheet` drawer (mobile) + `Badge` | Sidebar kiri di desktop yang bisa diciutkan; di ponsel menjadi drawer yang dibuka dari tombol menu. Menu **Failed & DLQ** dan **Unrouted** menampilkan badge counter real-time. Header atas memuat judul aplikasi, indikator role `Admin`, toggle tema, dan status koneksi. |
| Dashboard | `Card`, `Chart` (Recharts via shadcn/ui Chart), `Badge`, `Alert` | 4 `Card` KPI ringkas (callback hari ini, success rate, antrean retry/DLQ, unrouted); `Chart` batang perbandingan `teladankids.com` vs `bisnislevelup.id`; daftar health endpoint platform dengan `Badge`; banner quick-action (`Alert`) menuju Retry Center / Unrouted bila ada item tertunda. |
| Retry Center (Failed & DLQ) | `DataTable` (TanStack Table), `Checkbox`, `Badge`, `AlertDialog`, `Textarea`, `Sonner`, `Sheet` | `DataTable` dengan `Checkbox` multi-select dan "select all" untuk **Bulk Retry**; `Badge` status (`retrying`, `DLQ`); `AlertDialog` konfirmasi **Retry Now**, **Bulk Retry**, dan **Manual Fallback** dengan `Textarea` alasan wajib (tombol konfirmasi nonaktif bila alasan kosong); hasil aksi ditampilkan lewat toast `Sonner`; klik baris membuka detail attempt. |
| Transaction & Callback Inspector | `Sheet` (sisi kanan), `Tabs`, `Button` copy, `ScrollArea` | Slide-over dari kanan berisi `Tabs`: **Ringkasan**, **Raw JSON Midtrans**, **Delivery Timeline**; tombol copy untuk `order_id` dan JSON. |
| Unrouted Orders | `Select`, `Switch`, `Button`, `AlertDialog` | `Select` memilih platform (`teladankids.com` / `bisnislevelup.id`), `Switch` "Buat prefix rule otomatis", `Button` **Assign & Kirim** dengan konfirmasi. |
| Routing Rules & Tester | `Input`, `Table`, `Dialog`, `Badge`, `Select` | `Input` live Order ID tester dengan feedback instan (platform + rule cocok, atau "Unrouted"); `Table` prioritas rule; `Dialog` untuk tambah/edit rule. |
| Platform & Vendor | `Card`, `Switch`, `Button`, `Input` read-only + copy | Kartu platform (webhook URL, toggle `notify_pending`, Test Ping); kotak Callback URL tunggal per vendor dengan tombol copy. |
| Audit Logs & Settings | `Table`, `Card`, `Switch`, `Badge` | `Table` kronologis audit (waktu WIB terbaru di atas); `Card` pengaturan kanal alert dan ringkasan akun admin tunggal. |
| Feedback umum | `Sonner`, `Skeleton`, `Alert` | Toast sukses/gagal, skeleton saat memuat data, alert inline untuk error. |

#### 9.6.3 Pola interaksi

1. **Aksi berisiko selalu dikonfirmasi.** Retry Now, Bulk Retry, Manual Fallback, dan Assign & Kirim membuka `AlertDialog` yang menampilkan ringkasan target dan meminta alasan wajib.
2. **Umpan balik langsung.** Setelah aksi, baris diperbarui, badge counter berubah, baris baru muncul di Audit Logs, dan toast `Sonner` muncul.
3. **Detail tanpa pindah halaman.** Inspector memakai `Sheet` sehingga daftar dan filter tetap terjaga.
4. **Mobile.** Tabel lebar berubah menjadi daftar kartu bertumpuk di layar kecil; aksi utama tetap terlihat tanpa scroll horizontal; target sentuh minimal 44 px.

### 9.7 Dampak ke skema database

Menu-menu di atas sebagian besar memakai tabel yang sudah ada di `erd.md`. Untuk kebutuhan yang belum punya tabel, berikut usulan tambahan (**belum** dimasukkan ke DDL `erd.md`):

| Kebutuhan | Usulan |
|---|---|
| Akun admin tunggal, password hash, 2FA, sesi | Tabel `admin_users` (maks. satu akun aktif) dan `admin_sessions` |
| Konfigurasi alert & kanal | Tabel `alert_settings` / `alert_channels` (secret kanal sebagai `secret_ref`) |
| Riwayat health check platform | Tabel `platform_health_checks`, atau simpan hasil terakhir di `platforms.metadata` |
| Hasil aksi pada audit | Dapat diturunkan dari `new_state` di `replay_audit_logs`; opsional tambah kolom `result` |

---

## 10. Roadmap Implementasi Bertahap

### Phase 1 — MVP Production (Midtrans + 2 platform)

- Endpoint inbound `/v1/callbacks/midtrans` + adapter Midtrans (verifikasi SHA512, normalisasi, idempotency).
- Schema PostgreSQL sesuai `erd.md` + seed awal.
- Standarisasi `order_id` diterapkan di teladankids.com dan bisnislevelup.id.
- Routing engine (exact, prefix, regex) + unrouted queue.
- Delivery worker dengan signed webhook, retry exponential backoff + jitter, DLQ.
- Admin API: replay single/batch, resolve unrouted, lihat DLQ, audit log.
- **Panel Admin (single role `Admin`/`Owner`) untuk monitoring dasar + retry manual:**
  - Login aman untuk satu akun admin.
  - Menu **Dashboard Monitoring** (KPI, breakdown per platform, health endpoint).
  - Menu **Failed & DLQ Queue (Retry Center)**: Retry Now, Bulk Retry, Manual Fallback / Mark Resolved dengan alasan wajib.
  - Menu **Unrouted Orders**: Assign Platform & Dispatch.
  - Menu **Transactions & Callbacks** versi dasar (daftar, filter, detail raw payload).
  - Menu **Audit & Replay Logs** versi dasar.
- Alert dasar (DLQ, unrouted, signature invalid).
- Migrasi URL: daftarkan URL Orchestrator di dashboard Midtrans, uji di sandbox lebih dulu, lalu production.

### Phase 2 — Hybrid lengkap & operasional

- Status Pull API untuk platform.
- Manual fallback mark-paid (bila belum masuk Phase 1).
- Reconciler terjadwal via Get Status Midtrans.
- **Panel Admin lengkap:**
  - Menu **Transactions & Callbacks** lengkap (timeline delivery attempts, status signature, export).
  - Menu **Platforms & Routing Rules** (test ping, rotasi HMAC secret, toggle `notify_pending`, atur prioritas rule, Live Order ID Routing Tester).
  - Menu **Payment Vendors & Credentials**.
  - Menu **Settings & Alerting** (ganti password, 2FA, kanal Telegram/WhatsApp/Email).
  - Filter lanjutan dan export CSV pada Audit & Replay Logs.
- Dukungan multi-credential: sandbox/production dan credential per platform.
- Rotasi secret webhook platform.
- Metrik & tracing yang lebih lengkap.

### Phase 3 — Multi-vendor & skala

- Adapter Xendit, Duitku, Tripay.
- Partitioning bulanan untuk `inbound_callbacks` dan `delivery_attempts`.
- Platform/tenant baru secara self-service (registrasi platform + prefix + routing rule) melalui Panel Admin.
- Tampilan vendor-specific di Panel Admin untuk Xendit/Duitku/Tripay (tetap satu role).
- Antrian eksternal (mis. Redis/SQS) bila volume melampaui kapasitas polling PostgreSQL.
- Laporan rekonsiliasi lintas vendor dan ekspor.

---

## Lampiran A — Keputusan yang sudah dikonfirmasi

| Topik | Keputusan |
|---|---|
| Mekanisme update status ke platform | Hybrid: webhook HTTP utama + fallback/manual replay |
| Akun Midtrans | Satu akun bersama (satu Server Key) untuk kedua platform saat ini |
| Format `order_id` | Didesain baru dengan prefix standar: `TK-YYYYMMDD-XXXXXX`, `BLU-YYYYMMDD-XXXXXX` |
| Panel Admin | Dibutuhkan untuk monitoring dan retry manual; **satu role saja** (`Admin`/`Owner`) |

## Lampiran B — Pertanyaan terbuka

1. Domain/hosting Orchestrator (mis. subdomain khusus) di Vercel.
2. URL endpoint webhook di masing-masing platform yang akan menerima notifikasi Orchestrator.
3. Apakah event `PENDING` perlu dikirim ke platform, atau cukup status final saja (default: hanya status final).
4. Kanal alert yang diinginkan (email, Slack, Telegram, WhatsApp).
5. Domain Panel Admin (mis. `orchestrator.<domain>/admin`) dan apakah akses dibatasi IP/VPN.
6. Apakah 2FA wajib sejak Phase 1 atau opsional.
