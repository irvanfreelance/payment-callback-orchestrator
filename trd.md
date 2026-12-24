# TRD — Payment Gateway Callback Orchestrator

| Item | Detail |
|---|---|
| Nama sistem | Payment Gateway Callback Orchestrator |
| Versi dokumen | 1.0 |
| Tanggal | 24 Desember 2026 |
| Dokumen terkait | [prd.md](./prd.md) v1.2, [erd.md](./erd.md), [claude.md](./claude.md), [agents.md](./agents.md) |
| Stack utama | Next.js (App Router, SSR) · Vercel · Neon Serverless PostgreSQL · Raw SQL |

---

## 1. Ringkasan Teknis & Prinsip Arsitektur

TRD ini menerjemahkan kebutuhan di `prd.md` dan model data di `erd.md` menjadi keputusan teknis implementasi. Bila ada perbedaan istilah, definisi bisnis tetap mengikuti `prd.md` dan skema tetap mengikuti `erd.md`.

### 1.1 Aturan arsitektur wajib

| # | Aturan | Penjelasan |
|---|---|---|
| A1 | **No SPA — Next.js App Router SSR only** | Seluruh aplikasi dibangun dengan Next.js App Router dan dirender di server (React Server Components sebagai default). File HTML/JSX statis atau prototipe visual hanya menjadi referensi desain, bukan kode produksi. Tidak ada SPA client-side routing sebagai arsitektur utama. |
| A2 | **Deploy di Vercel** | Aplikasi, API route, dan worker berjalan di Vercel. Secret disimpan di Vercel Environment Variables. |
| A3 | **Neon Serverless PostgreSQL + Raw SQL only** | Database memakai Neon Serverless PostgreSQL melalui `@neondatabase/serverless`. Semua akses data runtime memakai **raw SQL terparameterisasi** (`$1`, `$2`, ...). |
| A4 | **Pemisahan layer ketat** | Tidak boleh ada SQL di komponen UI (`components/**`), di `page.tsx`, atau di Client Component. Setiap model punya API route `app/api/{model}/route.ts`, dan SQL-nya berada di `lib/db/queries/{model}.ts`. |
| A5 | **Drizzle hanya untuk migrasi & seeding** | `drizzle-kit` dan skrip migrasi/seed hanya dipakai untuk schema migration dan seeding idempotent. Drizzle **tidak boleh** dipakai sebagai ORM runtime (`db.select()`, `db.insert()`, `db.query.*`, dll.). |
| A6 | **Komponen reusable shadcn/ui** | UI memakai shadcn/ui + Tailwind CSS + Lucide, dengan komponen bersama yang dapat dipakai ulang. |
| A7 | **Dependency wajib** | PDF, XLSX, dnd-kit, Recharts, dan Tiptap dipakai sesuai pemetaan di bagian 3.2. |
| A8 | **High traffic, tetap nyaman** | Fast ACK < 300 ms, koneksi pooled, worker aman konkuren, pagination berbasis cursor, caching, dan UX yang responsif. |

### 1.2 Prinsip desain turunan

1. **Server Component sebagai default.** Client Component hanya untuk interaksi (form, drag-and-drop, chart, editor, dialog).
2. **Persist first, ACK fast.** Callback valid disimpan sebelum dibalas 200 (sesuai `prd.md` bagian 3.4).
3. **Idempotent by design.** Inbound memakai unique partial index idempotency; outbound memakai `event_id` yang stabil.
4. **Secret tidak pernah di database.** Database hanya menyimpan `secret_ref`; nilai secret ada di environment variable.
5. **Semua aksi manual teraudit.** Replay, fallback, override routing, dan perubahan konfigurasi dicatat di `replay_audit_logs`.

### 1.3 Catatan keselarasan dengan dokumen lain

- `prd.md` bagian 8 mendefinisikan endpoint inbound `/v1/callbacks/{vendor_code}`. Handler-nya berada di `app/api/callbacks/[vendor_code]/route.ts` dan dipetakan ke path publik `/v1/callbacks/:vendor_code` melalui `rewrites` di `next.config.ts`, sehingga kontrak URL ke Midtrans tidak berubah.
- Endpoint Admin pada `prd.md` bagian 8.4 dengan prefix `/v1/admin/...` dipetakan ke route per model `/api/{model}/...` (lihat bagian 5.3). Bila kontrak `/v1/admin` perlu dipertahankan untuk klien lain, tambahkan `rewrites` yang sesuai.

---

## 2. Tech Stack

| Layer | Teknologi | Catatan |
|---|---|---|
| Framework | Next.js (App Router) versi stabil terbaru | RSC, Suspense streaming, Route Handlers |
| Bahasa | TypeScript (strict) | Validasi input API memakai Zod |
| UI | shadcn/ui, Tailwind CSS, Lucide React | Light/dark mode, mobile-first |
| Tabel interaktif | TanStack Table (bawaan pola shadcn DataTable) | Sorting, filter, pagination |
| Database | Neon Serverless PostgreSQL | Driver `@neondatabase/serverless` |
| Akses data runtime | Raw SQL terparameterisasi | Melalui `lib/db/queries/*` |
| Migrasi & seed | `drizzle-kit` + file SQL migrasi + skrip seed | Tidak dipakai runtime |
| Hosting | Vercel | Node.js runtime untuk route yang memakai `crypto` dan driver Neon |
| Penjadwalan | Vercel Cron | Memicu worker delivery, rekonsiliasi, dan health check |
| Ekspor | PDF (`@react-pdf/renderer`), Excel (`exceljs`) | Dibuat di server (Route Handler) |
| Interaksi | dnd-kit, Recharts, Tiptap | Client Component |

---

## 3. Matriks Dependency

### 3.1 Dependency inti

| Package | Kegunaan | Dipakai di |
|---|---|---|
| `next`, `react`, `react-dom` | Framework SSR | Seluruh aplikasi |
| `@neondatabase/serverless` | Driver Neon (HTTP untuk query tunggal, `Pool` untuk transaksi) | `lib/db/client.ts` |
| `drizzle-kit` (dev) | Generate/menjalankan migrasi SQL | CI/CD migrasi, lokal |
| `zod` | Validasi body, query, dan params API | `app/api/**` |
| `tailwindcss`, shadcn/ui, `lucide-react` | UI | `components/**` |
| `@tanstack/react-table` | DataTable | `components/shared/data-table*` |
| `sonner` | Toast notifikasi | Admin Panel |

### 3.2 Dependency wajib & pemetaan penggunaan

| Dependency | Package | Penggunaan konkret | Lokasi |
|---|---|---|---|
| **PDF** | `@react-pdf/renderer` (alternatif: `pdfkit`, `jspdf`) | Ekspor laporan transaksi per periode, bukti rekonsiliasi (daftar order PAID vs status delivery), dan laporan audit replay | `app/api/exports/pdf/route.ts`, `lib/exports/pdf/*` |
| **XLSX** | `exceljs` (alternatif: `xlsx`) | Ekspor data transaksi, antrean DLQ, dan log rekonsiliasi ke `.xlsx` dengan sheet terpisah | `app/api/exports/xlsx/route.ts`, `lib/exports/xlsx/*` |
| **dnd-kit** | `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | Drag-and-drop urutan prioritas `routing_rules` di halaman Platforms & Routing Rules; pengurutan kolom tabel dan widget dashboard (preferensi tampilan admin) | `components/shared/sortable-rules.tsx`, `components/shared/sortable-widgets.tsx` |
| **Recharts** | `recharts` (pola shadcn/ui Chart) | Grafik tren callback harian, delivery success rate, perbandingan volume `teladankids.com` vs `bisnislevelup.id` | `components/shared/charts/*` |
| **Tiptap** | `@tiptap/react`, `@tiptap/starter-kit` | Rich text editor untuk catatan insiden/SOP penanganan DLQ, catatan eskalasi manual fallback, dokumentasi internal admin | `components/shared/rich-text-editor.tsx` |

Catatan desain:
- Ekspor PDF/XLSX **selalu dibuat di server** agar tidak membebani browser dan agar data melewati otorisasi admin.
- Untuk urutan prioritas routing via dnd-kit, hasil urutan disimpan sebagai nilai `priority` melalui API `app/api/routing-rules/route.ts` (PATCH batch).
- Catatan Tiptap disimpan sebagai JSON dokumen Tiptap. Bila belum ada tabel untuk catatan, tambahkan tabel baru melalui migrasi (misalnya `admin_notes`), jangan menyimpan di kolom yang tidak sesuai.

---

## 4. Arsitektur Sistem

### 4.1 Diagram arsitektur

```mermaid
flowchart LR
    PG["Midtrans"] -->|"POST /v1/callbacks/midtrans"| RW["next.config rewrites"]
    RW --> IN["app/api/callbacks/[vendor_code]/route.ts"]
    IN --> ADP["Vendor Adapter<br/>verifikasi SHA512"]
    ADP --> Q1["lib/db/queries/inbound-callbacks.ts"]
    Q1 --> NEON[("Neon PostgreSQL<br/>pooled -pooler")]

    CRON["Vercel Cron"] --> WK["app/api/workers/delivery/route.ts"]
    WK --> Q2["lib/db/queries/delivery-jobs.ts<br/>FOR UPDATE SKIP LOCKED"]
    Q2 --> NEON
    WK -->|"POST signed webhook"| TK["teladankids.com"]
    WK -->|"POST signed webhook"| BLU["bisnislevelup.id"]

    ADM["Admin (browser)"] --> SSR["Next.js SSR Pages<br/>app/admin/**"]
    SSR --> SVC["lib/services/*"]
    SVC --> Q3["lib/db/queries/{model}.ts"]
    Q3 --> NEON
    ADM -->|"aksi interaktif"| API["app/api/{model}/route.ts"]
    API --> Q3
    API --> EXP["lib/exports<br/>PDF / XLSX"]
```

### 4.2 Alur inbound callback

1. Midtrans mengirim `POST /v1/callbacks/midtrans`, yang di-rewrite ke `app/api/callbacks/[vendor_code]/route.ts`.
2. Handler membaca raw body, memilih adapter vendor, dan memuat `secret_ref` credential aktif.
3. Nilai secret diambil dari environment variable yang ditunjuk `secret_ref` (misalnya `secret_ref = env://MIDTRANS_PROD_SERVER_KEY`).
4. Verifikasi `signature_key = SHA512(order_id + status_code + gross_amount + ServerKey)` dengan perbandingan constant-time.
5. Simpan raw event ke `inbound_callbacks` (idempotent memakai unique partial index).
6. Bila event baru: normalisasi status, upsert `payment_transactions`, routing berdasarkan `order_id`, lalu buat `delivery_jobs`.
7. Balas **200 OK** secepat mungkin (target p95 < 300 ms). Pengiriman ke platform dilakukan worker, bukan di dalam request inbound.
8. Opsional: setelah respons dijadwalkan, panggil worker melalui `waitUntil` agar delivery pertama lebih cepat tanpa menahan ACK.

### 4.3 Alur worker delivery

1. Vercel Cron memanggil `app/api/workers/delivery/route.ts` dengan header `Authorization: Bearer <CRON_SECRET>`.
2. Worker mengklaim batch job memakai `FOR UPDATE SKIP LOCKED` (lihat bagian 7.3).
3. Untuk setiap job: ambil secret HMAC platform dari env, tandatangani payload, kirim POST dengan timeout (default 10 detik).
4. Respons 2xx → `delivered`. Gagal → `retrying` dengan backoff eksponensial + jitter. Melewati `max_attempts` → `dead` (DLQ) dan alert.
5. Setiap percobaan dicatat di `delivery_attempts`.

### 4.4 Alur Admin Panel (SSR)

1. Request halaman `/admin/**` dirender di server. Layout memeriksa sesi admin.
2. Server Component memanggil `lib/services/*`, yang memanggil `lib/db/queries/{model}.ts` langsung di server (tanpa HTTP loopback ke API route sendiri).
3. Data awal dikirim sebagai HTML; bagian lambat dibungkus `<Suspense>` dengan skeleton.
4. Aksi interaktif (retry, bulk retry, fallback, drag prioritas, ekspor) memanggil `app/api/{model}/...` dari Client Component, lalu `router.refresh()` untuk memuat ulang data server.

---

## 5. Struktur Direktori Proyek

```text
.
├── app/
│   ├── layout.tsx
│   ├── (auth)/
│   │   └── login/page.tsx
│   ├── admin/
│   │   ├── layout.tsx                  # shell Admin Panel (Sidebar + header), cek sesi
│   │   ├── page.tsx                    # Dashboard
│   │   ├── retry-center/page.tsx
│   │   ├── unrouted/page.tsx
│   │   ├── transactions/page.tsx
│   │   ├── platforms/page.tsx
│   │   ├── vendors/page.tsx
│   │   ├── audit/page.tsx
│   │   ├── settings/page.tsx
│   │   └── loading.tsx
│   └── api/
│       ├── callbacks/[vendor_code]/route.ts      # inbound webhook
│       ├── payment-vendors/route.ts
│       ├── payment-vendors/[id]/route.ts
│       ├── vendor-credentials/route.ts
│       ├── vendor-credentials/[id]/route.ts
│       ├── platforms/route.ts
│       ├── platforms/[id]/route.ts
│       ├── platforms/[id]/test-ping/route.ts
│       ├── routing-rules/route.ts                # termasuk PATCH urutan prioritas
│       ├── routing-rules/test/route.ts           # routing tester (dry-run)
│       ├── inbound-callbacks/route.ts
│       ├── inbound-callbacks/[id]/route.ts
│       ├── payment-transactions/route.ts
│       ├── payment-transactions/[id]/route.ts
│       ├── delivery-jobs/route.ts
│       ├── delivery-jobs/[id]/route.ts
│       ├── delivery-jobs/[id]/retry/route.ts
│       ├── delivery-jobs/[id]/fallback/route.ts
│       ├── delivery-jobs/bulk-retry/route.ts
│       ├── delivery-attempts/route.ts
│       ├── replay-audit-logs/route.ts
│       ├── unrouted/route.ts
│       ├── unrouted/[id]/resolve/route.ts
│       ├── dashboard/route.ts
│       ├── exports/pdf/route.ts
│       ├── exports/xlsx/route.ts
│       ├── auth/login/route.ts
│       ├── auth/logout/route.ts
│       └── workers/
│           ├── delivery/route.ts                 # dipanggil Vercel Cron
│           ├── reconciliation/route.ts
│           └── health/route.ts
├── components/
│   ├── ui/                             # komponen dasar shadcn/ui
│   └── shared/                         # komponen reusable lintas halaman
│       ├── data-table.tsx
│       ├── status-badge.tsx
│       ├── payload-inspector-sheet.tsx
│       ├── confirm-reason-dialog.tsx
│       ├── order-id-tester.tsx
│       ├── export-buttons.tsx
│       ├── sortable-rules.tsx
│       ├── sortable-widgets.tsx
│       ├── rich-text-editor.tsx
│       ├── cursor-pagination.tsx
│       └── charts/
├── lib/
│   ├── db/
│   │   ├── client.ts                   # koneksi Neon (HTTP + Pool)
│   │   └── queries/
│   │       ├── payment-vendors.ts
│   │       ├── vendor-credentials.ts
│   │       ├── platforms.ts
│   │       ├── routing-rules.ts
│   │       ├── inbound-callbacks.ts
│   │       ├── payment-transactions.ts
│   │       ├── delivery-jobs.ts
│   │       ├── delivery-attempts.ts
│   │       ├── replay-audit-logs.ts
│   │       └── dashboard.ts
│   ├── services/                       # orkestrasi bisnis per domain
│   ├── vendors/                        # adapter: midtrans.ts, (xendit.ts nanti)
│   ├── security/                       # signature, HMAC, session, secret resolver
│   ├── exports/                        # pdf/, xlsx/
│   ├── pagination/                     # cursor encode/decode
│   └── validation/                     # skema Zod
├── drizzle/
│   ├── migrations/                     # file SQL migrasi
│   └── seed/
│       ├── seed.ts                     # seed idempotent (raw SQL)
│       └── data/
├── drizzle.config.ts
├── next.config.ts
├── vercel.json                         # jadwal cron
└── .env.example
```

### 5.1 Aturan penempatan kode

| Jenis kode | Boleh berisi SQL? | Keterangan |
|---|---|---|
| `lib/db/queries/{model}.ts` | **Ya** | Satu-satunya tempat SQL runtime per model |
| `lib/db/client.ts` | Hanya helper eksekusi | Menyediakan `sql`/pool, tanpa query domain |
| `app/api/**/route.ts` | Tidak | Validasi, otorisasi, panggil service/queries, bentuk respons |
| `lib/services/**` | Tidak | Logika bisnis, transaksi lintas model |
| `app/**/page.tsx`, `layout.tsx` | Tidak | Ambil data lewat `lib/services` |
| `components/**` | Tidak | Presentasi dan interaksi saja |
| `drizzle/**` | Ya (migrasi/seed) | Tidak diimpor oleh kode runtime |

### 5.2 Komponen reusable utama

| Komponen | Fungsi | Dipakai di |
|---|---|---|
| `DataTable` | Tabel generik berbasis TanStack Table, mendukung cursor pagination dan kolom yang dapat diurutkan | Semua halaman daftar |
| `StatusBadge` | Badge status ternormalisasi/delivery (`PAID`, `delivered`, `dead`, dll.) | Dashboard, Retry Center, Transaksi |
| `PayloadInspectorSheet` | Sheet slide-over kanan dengan tab Ringkasan, Raw JSON, Delivery Timeline | Transaksi, Retry Center |
| `ConfirmReasonDialog` | Dialog konfirmasi dengan alasan wajib | Retry, Bulk Retry, Fallback, Resolve Unrouted |
| `OrderIdTester` | Input tester routing `order_id` (dry-run) | Platforms & Routing Rules |
| `ExportButtons` | Tombol ekspor PDF/XLSX | Transaksi, DLQ, Audit |
| `SortableRules` | Daftar rule yang dapat di-drag (dnd-kit) | Platforms & Routing Rules |
| `RichTextEditor` | Editor Tiptap | Catatan insiden, SOP, eskalasi |

### 5.3 Pemetaan endpoint `prd.md` ke route per model

| Endpoint di `prd.md` | Route implementasi |
|---|---|
| `POST /v1/callbacks/{vendor_code}` | `app/api/callbacks/[vendor_code]/route.ts` (rewrite dari `/v1/callbacks/:vendor_code`) |
| `GET /v1/admin/dashboard/summary` | `GET /api/dashboard` |
| `GET /v1/admin/delivery-jobs` | `GET /api/delivery-jobs` |
| `POST /v1/admin/delivery-jobs/{id}/replay` | `POST /api/delivery-jobs/{id}/retry` |
| `POST /v1/admin/delivery-jobs/replay-batch` | `POST /api/delivery-jobs/bulk-retry` |
| `POST /v1/admin/delivery-jobs/{id}/resolve-fallback` | `POST /api/delivery-jobs/{id}/fallback` |
| `GET /v1/admin/unrouted` | `GET /api/unrouted` |
| `POST /v1/admin/unrouted/{callback_id}/resolve` | `POST /api/unrouted/{id}/resolve` |
| `GET /v1/admin/transactions` | `GET /api/payment-transactions` |
| `GET /v1/admin/callbacks` | `GET /api/inbound-callbacks` |
| `GET/POST/PATCH /v1/admin/routing-rules` | `/api/routing-rules` |
| `POST /v1/admin/routing-rules/test` | `POST /api/routing-rules/test` |
| `GET /v1/admin/audit-logs` | `GET /api/replay-audit-logs` |
| `GET/POST/PATCH /v1/admin/platforms` | `/api/platforms` |
| `GET/POST/PATCH /v1/admin/vendors` | `/api/payment-vendors` |
| `GET/POST/PATCH /v1/admin/vendor-credentials` | `/api/vendor-credentials` |

---

## 6. Standar Akses Database

### 6.1 Koneksi Neon

- `DATABASE_URL`: connection string **pooled** (host dengan akhiran `-pooler`) untuk runtime aplikasi dan worker.
- `DIRECT_URL`: connection string **direct** (tanpa pooler) untuk migrasi `drizzle-kit` dan seed.
- Query tunggal memakai driver HTTP Neon (latensi rendah, cocok untuk serverless). Operasi yang butuh transaksi interaktif (misalnya klaim job + update, atau upsert transaksi + insert job + audit) memakai `Pool` dari `@neondatabase/serverless` dengan WebSocket, dan koneksi dilepas setelah selesai.

```ts
// lib/db/client.ts
import { neon, Pool, type PoolClient } from "@neondatabase/serverless";

export const sql = neon(process.env.DATABASE_URL!);

export async function withTransaction<T>(
  fn: (tx: PoolClient) => Promise<T>,
): Promise<T> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}
```

### 6.2 Aturan raw SQL

1. Semua nilai dinamis dikirim sebagai parameter (`$1`, `$2`). **Dilarang** menyusun nilai dengan string concatenation atau template literal yang menyisipkan input.
2. Nama kolom untuk sorting/filter dinamis dipilih dari **allowlist** di kode, bukan dari input langsung.
3. Setiap fungsi query mengembalikan tipe yang jelas (misalnya `DeliveryJobRow`).
4. Query daftar besar selalu memakai `LIMIT` dan cursor.
5. Tidak ada `SELECT *` pada query produksi; sebutkan kolom yang dibutuhkan.

### 6.3 Contoh `lib/db/queries/delivery-jobs.ts`

```ts
// lib/db/queries/delivery-jobs.ts
import { sql } from "@/lib/db/client";
import type { PoolClient } from "@neondatabase/serverless";

export type DeliveryJobRow = {
  id: string;
  event_id: string;
  order_id: string;
  platform_code: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  next_retry_at: string;
  last_http_status: number | null;
  last_error: string | null;
  created_at: string;
};

type Cursor = { createdAt: string; id: string } | null;

export async function listDeliveryJobs(params: {
  status: string | null;
  platformCode: string | null;
  limit: number;
  cursor: Cursor;
}): Promise<DeliveryJobRow[]> {
  const rows = await sql(
    "SELECT dj.id, dj.event_id, pt.order_id, p.code AS platform_code, " +
    "dj.status, dj.attempt_count, dj.max_attempts, dj.next_retry_at, " +
    "dj.last_http_status, dj.last_error, dj.created_at " +
    "FROM delivery_jobs dj " +
    "JOIN payment_transactions pt ON pt.id = dj.payment_transaction_id " +
    "JOIN platforms p ON p.id = dj.platform_id " +
    "WHERE ($1::text IS NULL OR dj.status = $1) " +
    "AND ($2::text IS NULL OR p.code = $2) " +
    "AND ($3::timestamptz IS NULL OR (dj.created_at, dj.id) < ($3::timestamptz, $4::uuid)) " +
    "ORDER BY dj.created_at DESC, dj.id DESC LIMIT $5",
    [
      params.status,
      params.platformCode,
      params.cursor?.createdAt ?? null,
      params.cursor?.id ?? null,
      params.limit,
    ],
  );
  return rows as DeliveryJobRow[];
}

// Dipanggil worker di dalam transaksi
export async function claimDueJobs(
  client: PoolClient,
  batchSize: number,
  workerId: string,
): Promise<DeliveryJobRow[]> {
  const result = await client.query(
    "WITH picked AS (" +
    "  SELECT id FROM delivery_jobs" +
    "  WHERE status IN ('pending', 'retrying') AND next_retry_at <= now()" +
    "  ORDER BY next_retry_at, priority" +
    "  LIMIT $1 FOR UPDATE SKIP LOCKED" +
    ") " +
    "UPDATE delivery_jobs dj " +
    "SET status = 'processing', locked_at = now(), locked_by = $2 " +
    "FROM picked WHERE dj.id = picked.id RETURNING dj.*",
    [batchSize, workerId],
  );
  return result.rows as DeliveryJobRow[];
}
```

> Catatan: pada kode nyata, SQL multiline ditulis sebagai string template biasa (backtick) di file `.ts`; parameter tetap dikirim terpisah sebagai array, bukan disisipkan ke string.

### 6.4 Contoh `app/api/delivery-jobs/route.ts`

```ts
// app/api/delivery-jobs/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/security/session";
import { listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";

export const runtime = "nodejs";

const QuerySchema = z.object({
  status: z.enum(["pending", "processing", "retrying", "delivered", "dead", "cancelled"]).nullable(),
  platform: z.enum(["TK", "BLU"]).nullable(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const parsed = QuerySchema.safeParse({
    status: sp.get("status"),
    platform: sp.get("platform"),
    limit: sp.get("limit") ?? undefined,
    cursor: sp.get("cursor"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  }

  const { status, platform, limit, cursor } = parsed.data;
  const rows = await listDeliveryJobs({
    status,
    platformCode: platform,
    limit: limit + 1,
    cursor: cursor ? decodeCursor(cursor) : null,
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];

  return NextResponse.json({
    items,
    next_cursor: hasMore && last ? encodeCursor({ createdAt: last.created_at, id: last.id }) : null,
  });
}
```

Contoh aksi retry (route handler hanya memanggil service; service menjalankan transaksi: requeue + tulis audit):

```ts
// app/api/delivery-jobs/[id]/retry/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/security/session";
import { retryDeliveryJob } from "@/lib/services/delivery-jobs";

export const runtime = "nodejs";

const Body = z.object({ reason: z.string().trim().min(3).max(500) });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  }
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "reason_required" }, { status: 400 });

  const result = await retryDeliveryJob({ jobId: id, reason: body.data.reason, actorId: auth.actorId });
  if (!result.updated) return NextResponse.json({ error: "not_retryable" }, { status: 409 });
  return NextResponse.json(result);
}
```

### 6.5 Drizzle: hanya migrasi & seed idempotent

**Diizinkan:**
- `drizzle-kit` untuk membuat/menjalankan file migrasi SQL di `drizzle/migrations/`.
- Skrip seed idempotent di `drizzle/seed/seed.ts`.

**Dilarang di runtime:**
- Mengimpor `drizzle-orm` di `app/**`, `lib/db/queries/**`, `lib/services/**`, atau `components/**`.
- Memakai `db.select()`, `db.insert()`, `db.update()`, `db.delete()`, `db.query.*`.

Tambahkan pemeriksaan di CI, misalnya:

```bash
# gagal bila drizzle-orm dipakai di kode runtime
! grep -R "drizzle-orm" app lib components
```

#### Contoh `drizzle.config.ts`

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  out: "./drizzle/migrations",
  dbCredentials: { url: process.env.DIRECT_URL! },
});
```

Migrasi ditulis sebagai SQL yang setara dengan DDL di `erd.md` (extension, tabel, constraint, trigger `set_updated_at`, index partial/BRIN/GIN).

#### Contoh seed idempotent

Seed memakai raw SQL dengan `ON CONFLICT`, sehingga aman dijalankan berulang kali. UUID eksplisit dipakai agar relasi antar seed tetap konsisten, sama seperti pendekatan di `erd.md`.

```ts
// drizzle/seed/seed.ts (ilustrasi; SQL multiline ditulis dengan backtick di file .ts)
await sql(
  "INSERT INTO payment_vendors (id, code, name, adapter_key, is_active) VALUES " +
  "('11111111-1111-4111-8111-000000000001', 'midtrans', 'Midtrans', 'midtrans', TRUE), " +
  "('11111111-1111-4111-8111-000000000002', 'xendit', 'Xendit', 'xendit', FALSE) " +
  "ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, " +
  "adapter_key = EXCLUDED.adapter_key, is_active = EXCLUDED.is_active",
);

await sql(
  "INSERT INTO platforms (id, code, name, domain, webhook_url, webhook_secret_ref) VALUES " +
  "('33333333-3333-4333-8333-000000000001', 'TK', 'Teladan Kids', 'teladankids.com', " +
  " 'https://teladankids.com/api/webhooks/payment-orchestrator', 'env://PLATFORM_TK_WEBHOOK_SECRET'), " +
  "('33333333-3333-4333-8333-000000000002', 'BLU', 'Bisnis Level Up', 'bisnislevelup.id', " +
  " 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'env://PLATFORM_BLU_WEBHOOK_SECRET') " +
  "ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, domain = EXCLUDED.domain, " +
  "webhook_url = EXCLUDED.webhook_url, webhook_secret_ref = EXCLUDED.webhook_secret_ref",
);

await sql(
  "INSERT INTO routing_rules (id, platform_id, match_type, pattern, priority, is_active, description) VALUES " +
  "('44444444-4444-4444-8444-000000000001', '33333333-3333-4333-8333-000000000001', 'prefix', 'TK-', 100, TRUE, 'Prefix standar Teladan Kids'), " +
  "('44444444-4444-4444-8444-000000000002', '33333333-3333-4333-8333-000000000002', 'prefix', 'BLU-', 100, TRUE, 'Prefix standar Bisnis Level Up') " +
  "ON CONFLICT (id) DO NOTHING",
);
```

Seed data skenario transaksi dari `erd.md` bagian 5 hanya dijalankan di environment development/staging, tidak di production.

---

## 7. Strategi SSR & Optimasi Performa High Traffic

### 7.1 SSR & rendering

| Teknik | Penerapan |
|---|---|
| React Server Components | Default untuk semua halaman admin; data diambil di server |
| Suspense + streaming | KPI, chart, dan tabel dimuat paralel; skeleton ditampilkan lebih dulu |
| Client Component minimal | Hanya untuk interaksi: dialog, dnd-kit, chart Recharts, editor Tiptap, filter |
| `loading.tsx` | Skeleton per segmen rute |
| Dynamic rendering | Halaman admin bersifat dinamis karena data operasional berubah terus; data referensi (vendor, platform) dapat di-cache singkat |
| Prefetch | `<Link>` Next.js untuk navigasi antar menu |

### 7.2 Fast ACK inbound (< 300 ms)

- Gunakan Node.js runtime; verifikasi SHA512 memakai modul `crypto` bawaan.
- Cache daftar credential aktif dan routing rules aktif di memori instance dengan TTL pendek (misalnya 30–60 detik) untuk mengurangi round-trip DB.
- Gabungkan insert idempotent dan pembacaan hasil dalam satu statement bila memungkinkan.
- Jangan memanggil platform tujuan di dalam request inbound.
- Target: p95 < 300 ms, p99 < 800 ms (sesuai NFR `prd.md`).

Contoh insert idempotent inbound:

```sql
INSERT INTO inbound_callbacks (
  vendor_id, vendor_credential_id, order_id, vendor_transaction_id,
  vendor_status, vendor_status_code, idempotency_key, signature_valid,
  raw_headers, raw_payload, source_ip
) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8::jsonb, $9::jsonb, $10::inet)
ON CONFLICT (vendor_id, idempotency_key)
  WHERE is_duplicate = FALSE AND signature_valid = TRUE
DO NOTHING
RETURNING id;
```

Bila tidak ada baris yang kembali, event adalah duplikat: simpan salinan dengan `is_duplicate = TRUE` untuk audit, lalu tetap balas 200.

### 7.3 Worker konkuren & SKIP LOCKED

- Klaim batch memakai `FOR UPDATE SKIP LOCKED` (bagian 6.3), sehingga beberapa eksekusi worker yang tumpang tindih tidak memproses job yang sama.
- Partial index `idx_delivery_jobs_worker_poll` pada `(next_retry_at, priority) WHERE status IN ('pending', 'retrying')` menjaga klaim tetap cepat.
- Job `processing` yang terkunci terlalu lama (worker timeout) dikembalikan ke `retrying` oleh reaper.
- Backoff: `delay = min(base * 2^(attempt-1), max_delay) * jitter(0.8–1.2)`, sesuai `prd.md` bagian 6.2.

### 7.4 Cursor-based pagination

- Tabel besar (`inbound_callbacks`, `payment_transactions`, `delivery_attempts`, `delivery_jobs`) memakai keyset pagination dengan pasangan `(created_at, id)`.
- Hindari `OFFSET` besar karena biayanya meningkat seiring jumlah baris yang dilewati.
- Cursor dikodekan base64url dan divalidasi sebelum dipakai.

```sql
SELECT id, order_id, normalized_status, created_at
FROM payment_transactions
WHERE ($1::timestamptz IS NULL OR (created_at, id) < ($1::timestamptz, $2::uuid))
ORDER BY created_at DESC, id DESC
LIMIT $3;
```

### 7.5 Caching

| Data | Strategi |
|---|---|
| Vendor, credential metadata, platform, routing rules | Cache memori instance TTL 30–60 detik; invalidasi saat admin mengubah konfigurasi |
| Dashboard KPI | Cache singkat (misalnya 15–30 detik) agar refresh berulang tidak membebani DB |
| Daftar transaksi/callback | Tidak di-cache atau cache sangat singkat; andalkan index dan cursor |

### 7.6 Rate limiting & circuit breaker ringan

- **Rate limiting** pada `/api/auth/login` (per IP) dan endpoint admin yang mahal (ekspor).
- **Circuit breaker per platform tujuan**: bila satu platform gagal berturut-turut melewati ambang (misalnya 5 kali), worker menunda pengiriman ke platform tersebut untuk sementara (misalnya 1–5 menit) dan membiarkan job tetap `retrying`. State breaker dapat disimpan di tabel kecil atau di memori instance; untuk konsistensi lintas instance, gunakan tabel.

### 7.7 UX saat trafik tinggi

- Debounced search (300 ms) untuk pencarian `order_id`.
- Skeleton loading untuk setiap blok data.
- Sonner toast untuk hasil aksi (retry, fallback, ekspor).
- Optimistic update hanya untuk aksi yang aman; status akhir selalu dikonfirmasi dari server.
- Tabel besar di ponsel berubah menjadi daftar kartu.

---

## 8. Keamanan & Manajemen Environment Variables

### 8.1 Pola `ENV + secret_ref`

- Kolom `vendor_credentials.secret_ref` dan `platforms.webhook_secret_ref` hanya berisi **referensi**, misalnya `env://MIDTRANS_PROD_SERVER_KEY`.
- Resolver secret (`lib/security/secrets.ts`) membaca nama env dari referensi dan mengambil nilainya dari `process.env`.
- Nilai secret tidak pernah dikirim ke client, tidak dicatat di log, dan tidak disimpan di database.

```ts
// lib/security/secrets.ts
export function resolveSecret(secretRef: string): string {
  if (!secretRef.startsWith("env://")) throw new Error("unsupported_secret_ref");
  const name = secretRef.slice("env://".length);
  const value = process.env[name];
  if (!value) throw new Error("secret_not_configured");
  return value;
}
```

### 8.2 `.env.example`

```dotenv
# Database
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/DB?sslmode=require
DIRECT_URL=postgresql://USER:PASSWORD@ep-xxxx.REGION.aws.neon.tech/DB?sslmode=require

# Midtrans (satu akun bersama untuk TK & BLU)
MIDTRANS_PROD_SERVER_KEY=
MIDTRANS_SANDBOX_SERVER_KEY=

# HMAC webhook ke platform tujuan
PLATFORM_TK_WEBHOOK_SECRET=
PLATFORM_BLU_WEBHOOK_SECRET=

# Admin auth (single role)
ADMIN_EMAIL=
ADMIN_PASSWORD_HASH=
ADMIN_SESSION_SECRET=
ADMIN_TOTP_SECRET=

# Cron / worker
CRON_SECRET=

# URL publik
APP_BASE_URL=https://orchestrator.example.id
```

### 8.3 Autentikasi admin single-role

- Satu akun admin (`Admin`/`Owner`), tanpa RBAC multi-role (sesuai `prd.md` bagian 9.2).
- Password diverifikasi terhadap `ADMIN_PASSWORD_HASH` (Argon2id).
- Sesi berupa cookie `HttpOnly`, `Secure`, `SameSite=Lax`, ditandatangani dengan `ADMIN_SESSION_SECRET`.
- 2FA TOTP opsional namun direkomendasikan.
- Semua `/api/**` admin memanggil `requireAdmin`; halaman `/admin/**` dilindungi di layout dan/atau middleware.
- Aksi yang mengubah state memeriksa header `Origin` untuk mitigasi CSRF.

### 8.4 Verifikasi signature Midtrans

```ts
import { createHash, timingSafeEqual } from "node:crypto";

export function verifyMidtransSignature(p: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
  signatureKey: string;
}): boolean {
  const expected = createHash("sha512")
    .update(p.orderId + p.statusCode + p.grossAmount + p.serverKey)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(p.signatureKey ?? "", "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
```

### 8.5 HMAC outbound ke platform

- Header: `X-Orchestrator-Event-Id`, `X-Orchestrator-Timestamp`, `X-Orchestrator-Signature`.
- Signature: `v1=` + hex HMAC-SHA256(secret platform, `timestamp + "." + raw_body`).
- Platform memverifikasi tanda tangan dan menolak timestamp yang terlalu lama (anti-replay), sesuai `prd.md` bagian 6.1.

### 8.6 Keamanan lain

- Validasi semua input dengan Zod.
- Header keamanan (CSP, `X-Content-Type-Options`, `Referrer-Policy`).
- Log terstruktur tanpa secret dan dengan masking data pelanggan bila perlu.
- Endpoint worker hanya menerima request dengan `CRON_SECRET`.

---

## 9. Testing, Observability, dan Deployment

### 9.1 Testing

| Jenis | Cakupan |
|---|---|
| Unit | Verifikasi SHA512, HMAC outbound, normalisasi status, routing resolver, backoff + jitter, cursor encode/decode |
| Integrasi DB | Query di `lib/db/queries/*` terhadap database Neon branch/test: idempotency inbound, klaim SKIP LOCKED konkuren, requeue retry, audit |
| API | Route handler: otorisasi, validasi, kode status, pagination |
| E2E | Alur admin: login → Retry Center → retry dengan alasan → audit tercatat; assign unrouted |
| Migrasi & seed | Jalankan migrasi dari nol, jalankan seed dua kali, pastikan hasil sama (idempotent) |
| Performa | Uji beban inbound untuk memastikan p95 ACK < 300 ms |

### 9.2 Observability

- Log terstruktur JSON dengan `correlation_id`, `order_id`, `vendor`, `platform`.
- Metrik: jumlah callback, rasio signature invalid, ACK latency, delivery success rate, ukuran DLQ, jumlah unrouted, status circuit breaker.
- Alert sesuai `prd.md` NFR-12: DLQ > 0, unrouted > 0 selama > 15 menit, lonjakan signature invalid, success rate < 95% dalam 10 menit.
- Vercel logs/observability dan monitoring Neon untuk query lambat.

### 9.3 `vercel.json` (contoh cron)

```json
{
  "crons": [
    { "path": "/api/workers/delivery", "schedule": "* * * * *" },
    { "path": "/api/workers/reconciliation", "schedule": "*/15 * * * *" },
    { "path": "/api/workers/health", "schedule": "*/5 * * * *" }
  ]
}
```

Frekuensi minimum cron bergantung pada paket Vercel yang digunakan; bila cron per menit tidak tersedia, gunakan pemicu eksternal yang aman atau `waitUntil` setelah inbound.

### 9.4 Checklist deployment Vercel + Neon

- [ ] Project Vercel terhubung ke repository; environment Preview dan Production terpisah.
- [ ] Neon: database production dan branch untuk preview/staging.
- [ ] `DATABASE_URL` memakai endpoint pooled (`-pooler`); `DIRECT_URL` memakai endpoint direct.
- [ ] Semua secret di bagian 8.2 terisi di Vercel Environment Variables (tidak di-commit).
- [ ] Migrasi dijalankan dengan `DIRECT_URL` sebelum deploy production.
- [ ] Seed master (vendor, platform, routing rules) dijalankan dan diverifikasi idempotent.
- [ ] `secret_ref` di `vendor_credentials` dan `platforms` menunjuk nama env yang benar.
- [ ] Route yang memakai `crypto`/driver Neon memakai runtime Node.js.
- [ ] Cron aktif dan endpoint worker menolak request tanpa `CRON_SECRET`.
- [ ] URL `/v1/callbacks/midtrans` dapat diakses dan dites dengan notifikasi sandbox Midtrans.
- [ ] Uji end-to-end: callback sandbox → tersimpan → delivery ke platform → status `delivered`.
- [ ] Admin Panel: login, dashboard SSR, retry dengan alasan, audit tercatat.
- [ ] Ekspor PDF dan XLSX berjalan.
- [ ] Pemeriksaan CI: `tsc --noEmit`, lint, build, dan larangan `drizzle-orm` di kode runtime.
