# Panduan Instruksi Proyek untuk Claude

Dokumen ini adalah panduan operasional untuk Claude (Claude Code) saat bekerja di repository **Payment Gateway Callback Orchestrator**. Semua instruksi ditulis dalam Bahasa Indonesia.

## 1. Konteks Proyek

- Sistem menerima callback dari payment gateway (awal: **Midtrans**) melalui **satu URL callback**, lalu meneruskan notifikasi ke platform tujuan: **teladankids.com** (`TK`) dan **bisnislevelup.id** (`BLU`), ditentukan dari `order_id`.
- Admin Panel single-role (`Admin`/`Owner`) untuk monitoring, retry manual, DLQ, unrouted, routing rules, dan audit.
- Stack: **Next.js App Router (SSR)**, **Vercel**, **Neon Serverless PostgreSQL**, **raw SQL**, UI **shadcn/ui**.

Dokumen acuan (baca sebelum mengubah kode):

| Dokumen | Isi |
|---|---|
| [`prd.md`](./prd.md) | Kebutuhan produk, alur orkestrasi, Admin Panel (v1.2) |
| [`erd.md`](./erd.md) | Skema PostgreSQL, index, seed |
| [`trd.md`](./trd.md) | Keputusan teknis, struktur direktori, standar akses data |
| [`agents.md`](./agents.md) | Standar umum untuk semua coding agent |

Urutan kebenaran: `prd.md` (bisnis) → `erd.md` (data) → `trd.md` (teknis).

## 2. Aturan Keras

### 2.1 ALWAYS

- **ALWAYS** gunakan Next.js App Router dengan **SSR**; React Server Components sebagai default.
- **ALWAYS** targetkan deployment **Vercel**; route yang memakai `crypto` atau driver Neon memakai runtime Node.js.
- **ALWAYS** akses database runtime dengan **raw SQL terparameterisasi** (`$1`, `$2`) melalui `@neondatabase/serverless`.
- **ALWAYS** letakkan SQL per model di `lib/db/queries/{model}.ts`.
- **ALWAYS** sediakan API route per model di `app/api/{model}/route.ts` (dan `[id]/route.ts` bila perlu).
- **ALWAYS** ambil data halaman SSR melalui `lib/services/*` → `lib/db/queries/*`.
- **ALWAYS** gunakan Drizzle (`drizzle-kit`) hanya untuk migrasi skema dan seed idempotent (`ON CONFLICT DO NOTHING` / `DO UPDATE`).
- **ALWAYS** simpan secret di environment variable; database hanya menyimpan `secret_ref` (misalnya `env://MIDTRANS_PROD_SERVER_KEY`).
- **ALWAYS** validasi input API dengan Zod dan lindungi endpoint admin dengan `requireAdmin`.
- **ALWAYS** catat aksi manual admin (retry, bulk retry, fallback, override routing) ke `replay_audit_logs` dengan alasan.
- **ALWAYS** gunakan komponen reusable shadcn/ui di `components/shared/` sebelum membuat komponen baru.
- **ALWAYS** gunakan cursor pagination untuk tabel besar.

### 2.2 NEVER

- **NEVER** membangun aplikasi sebagai SPA atau menjadikan file HTML/JSX statis sebagai kode produksi.
- **NEVER** menulis SQL di `components/**`, `page.tsx`, `layout.tsx`, atau Client Component.
- **NEVER** menyisipkan input pengguna ke string SQL (concatenation / interpolasi).
- **NEVER** memakai Drizzle sebagai ORM runtime: tidak ada `drizzle-orm`, `db.select()`, `db.insert()`, `db.update()`, `db.delete()`, atau `db.query.*` di kode runtime.
- **NEVER** menyimpan Server Key, HMAC secret, atau password plaintext di database, log, atau respons API.
- **NEVER** mengirim callback ke platform tujuan di dalam request inbound; pengiriman dilakukan worker.
- **NEVER** memakai `OFFSET` besar untuk paginasi tabel besar.
- **NEVER** mengubah skema tanpa file migrasi.
- **NEVER** menjalankan seed skenario transaksi di production.

## 3. Peta Direktori

```text
app/admin/**                      halaman Admin Panel (SSR)
app/api/callbacks/[vendor_code]/  inbound webhook (publik: /v1/callbacks/:vendor_code via rewrite)
app/api/{model}/route.ts          API per model
app/api/workers/**                worker yang dipicu Vercel Cron
components/ui/**                  komponen dasar shadcn/ui
components/shared/**              komponen reusable (DataTable, StatusBadge, dll.)
lib/db/client.ts                  koneksi Neon
lib/db/queries/{model}.ts         raw SQL per model
lib/services/**                   logika bisnis
lib/vendors/**                    adapter vendor
lib/security/**                   signature, HMAC, session, secret resolver
drizzle/migrations/**             migrasi SQL
drizzle/seed/**                   seed idempotent
```

## 4. Dependency Wajib

| Dependency | Penggunaan |
|---|---|
| PDF (`@react-pdf/renderer` / `pdfkit` / `jspdf`) | Laporan transaksi, bukti rekonsiliasi, laporan audit replay |
| XLSX (`exceljs` / `xlsx`) | Ekspor transaksi, antrean DLQ, log rekonsiliasi |
| dnd-kit | Drag-and-drop prioritas `routing_rules`, urutan kolom/widget dashboard |
| Recharts (pola shadcn/ui Chart) | Tren callback harian, success rate, perbandingan TK vs BLU |
| Tiptap | Catatan insiden/SOP DLQ, eskalasi fallback, dokumentasi internal |

## 5. Alur Kerja Fitur Baru

1. Baca `prd.md`, `erd.md`, dan `trd.md` bagian terkait.
2. Bila perlu perubahan skema: buat migrasi SQL di `drizzle/migrations/`, lalu jalankan dengan `DIRECT_URL`.
3. Tambahkan/ubah fungsi di `lib/db/queries/{model}.ts` (raw SQL terparameterisasi).
4. Tambahkan logika di `lib/services/{model}.ts` bila ada orkestrasi lintas query/transaksi.
5. Tambahkan/ubah `app/api/{model}/route.ts` (validasi Zod, `requireAdmin`, panggil service/queries).
6. Buat halaman SSR `app/admin/**/page.tsx` yang mengambil data lewat service.
7. Gunakan/komposisi komponen reusable `components/shared/`; tandai `"use client"` hanya bila perlu interaksi.
8. Jalankan verifikasi (bagian 7).

## 6. Keamanan

- Pola `ENV + secret_ref`: resolver `lib/security/secrets.ts` mengubah `env://NAMA` menjadi nilai `process.env.NAMA`.
- Verifikasi Midtrans: `SHA512(order_id + status_code + gross_amount + ServerKey)`, bandingkan constant-time.
- HMAC outbound: `v1=` + HMAC-SHA256(secret platform, `timestamp + "." + raw_body`).
- Endpoint worker hanya menerima `Authorization: Bearer <CRON_SECRET>`.
- Admin single-role; cookie sesi `HttpOnly`, `Secure`, `SameSite=Lax`.

## 7. Verifikasi Sebelum Selesai

```bash
npx tsc --noEmit
npm run lint
npm run build
# pastikan tidak ada drizzle-orm di kode runtime
! grep -R "drizzle-orm" app lib components
# pastikan tidak ada SQL di komponen/halaman
! grep -RniE "SELECT |INSERT INTO|UPDATE .* SET|DELETE FROM" components app/admin
# uji seed idempotent: jalankan dua kali, hasil harus sama
npm run db:seed && npm run db:seed
```

Checklist:
- [ ] Tidak ada SQL di komponen UI atau `page.tsx`.
- [ ] Semua query terparameterisasi.
- [ ] Tidak ada penggunaan Drizzle ORM runtime.
- [ ] Endpoint admin terlindungi dan input tervalidasi.
- [ ] Aksi manual tercatat di audit log.
- [ ] Migrasi dan seed idempotent berjalan.
- [ ] Typecheck, lint, dan build lulus.
