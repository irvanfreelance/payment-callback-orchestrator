# AGENTS.md — Standar untuk AI Coding Agents

Panduan ini berlaku untuk semua AI coding agent yang bekerja di repository **Payment Gateway Callback Orchestrator**. Ditulis dalam Bahasa Indonesia.

## 1. Scope & Sumber Kebenaran

Sistem mengorkestrasi callback payment gateway: satu URL callback menerima notifikasi (awal: Midtrans), lalu meneruskan ke platform tujuan (`teladankids.com`, `bisnislevelup.id`) berdasarkan `order_id`, dengan Admin Panel single-role untuk monitoring dan retry manual.

| Prioritas | Dokumen | Menentukan |
|---|---|---|
| 1 | [`prd.md`](./prd.md) (v1.2) | Kebutuhan bisnis, alur, Admin Panel |
| 2 | [`erd.md`](./erd.md) | Skema database, index, seed |
| 3 | [`trd.md`](./trd.md) | Stack, struktur kode, standar teknis |
| 4 | [`claude.md`](./claude.md) | Aturan operasional ringkas |

Kelima dokumen (`prd.md`, `erd.md`, `trd.md`, `claude.md`, `agents.md`) diselaraskan sebagai satu spesifikasi; `trd.md` merinci implementasi teknisnya.

## 2. Aturan Arsitektur Non-Negotiable

1. **No SPA — Next.js App Router SSR only.** File HTML/JSX statis atau prototipe hanya referensi desain. RSC default, Suspense/streaming, Client Component minimal.
2. **Deploy di Vercel.** Secret di Vercel Environment Variables. Worker dipicu Vercel Cron.
3. **Neon Serverless PostgreSQL + raw SQL only.** Driver `@neondatabase/serverless`; `DATABASE_URL` pooled (`-pooler`) untuk runtime, `DIRECT_URL` untuk migrasi/seed.
4. **Zero raw SQL di UI.** Tidak ada SQL di `components/**`, `page.tsx`, atau Client Component.
5. **API route per model.** `app/api/{model}/route.ts` dan `app/api/{model}/[id]/route.ts`; inbound di `app/api/callbacks/[vendor_code]/route.ts`.
6. **SQL per model di `lib/db/queries/{model}.ts`.** Semua nilai dinamis sebagai parameter `$1`, `$2`.
7. **Drizzle hanya migrasi & seed idempotent.** Zero ORM runtime.
8. **shadcn/ui + Tailwind + Lucide**, komponen reusable.
9. **Dependency wajib:** PDF, XLSX, dnd-kit, Recharts, Tiptap (lihat bagian 6).
10. **Optimasi high traffic:** fast ACK < 300 ms, pooled connection, `FOR UPDATE SKIP LOCKED`, cursor pagination, caching, rate limiting, circuit breaker ringan.

## 3. Peta Direktori

```text
app/
  admin/                         halaman Admin Panel (SSR)
  api/
    callbacks/[vendor_code]/     inbound webhook
    {model}/route.ts             API per model
    {model}/[id]/route.ts        API detail/aksi per item
    workers/                     worker cron
components/
  ui/                            shadcn/ui dasar
  shared/                        komponen reusable
lib/
  db/client.ts                   koneksi Neon
  db/queries/{model}.ts          raw SQL per model
  services/                      logika bisnis
  vendors/                       adapter vendor
  security/                      signature, HMAC, session, secret
  exports/                       PDF, XLSX
drizzle/
  migrations/                    migrasi SQL
  seed/                          seed idempotent
```

Model utama (sesuai `erd.md`): `payment-vendors`, `vendor-credentials`, `platforms`, `routing-rules`, `inbound-callbacks`, `payment-transactions`, `delivery-jobs`, `delivery-attempts`, `replay-audit-logs`, serta `dashboard`.

## 4. Alur Kerja Membuat Fitur / Model Baru

1. **Pahami kebutuhan** dari `prd.md` dan data dari `erd.md`.
2. **Migrasi SQL via Drizzle**: buat file migrasi SQL di `drizzle/migrations/`; jalankan memakai `DIRECT_URL`. Sertakan constraint dan index yang diperlukan.
3. **Query layer**: buat/ubah `lib/db/queries/{model}.ts` dengan raw SQL terparameterisasi dan tipe hasil yang jelas.
4. **Service layer** (bila perlu): `lib/services/{model}.ts` untuk transaksi dan orkestrasi lintas model, termasuk penulisan audit.
5. **API route**: buat `app/api/{model}/route.ts` (dan `[id]`), dengan validasi Zod dan `requireAdmin` untuk endpoint admin.
6. **Komponen reusable shadcn/ui**: gunakan atau tambahkan di `components/shared/`.
7. **Halaman SSR**: buat `app/admin/**/page.tsx` yang mengambil data lewat service di server; bungkus bagian lambat dengan `Suspense` dan skeleton.
8. **Seed** (bila perlu data awal): tambahkan seed idempotent dengan `ON CONFLICT`.
9. **Validasi**: jalankan checklist bagian 7.

## 5. Keselamatan Database & Secret

- Jangan pernah menyusun SQL dengan input mentah; gunakan parameter.
- Sorting/filter dinamis memakai allowlist kolom.
- Jangan menjalankan migrasi destruktif tanpa persetujuan eksplisit.
- Secret payment gateway (`MIDTRANS_PROD_SERVER_KEY`, `MIDTRANS_SANDBOX_SERVER_KEY`) dan HMAC platform hanya di environment variable.
- Database hanya menyimpan `secret_ref` (misalnya `env://MIDTRANS_PROD_SERVER_KEY`) dan metadata.
- Jangan log secret, signature penuh, atau data pelanggan tanpa masking.
- Aksi manual admin wajib menyertakan alasan dan tercatat di `replay_audit_logs`.
- Seed skenario transaksi hanya untuk development/staging.

## 6. Dependency Wajib

| Dependency | Penggunaan |
|---|---|
| PDF (`@react-pdf/renderer` / `pdfkit` / `jspdf`) | Ekspor laporan transaksi, bukti rekonsiliasi, laporan audit replay |
| XLSX (`exceljs` / `xlsx`) | Ekspor transaksi, antrean DLQ, log rekonsiliasi |
| dnd-kit (`@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`) | Drag-and-drop prioritas `routing_rules`, urutan kolom/widget dashboard |
| Recharts (pola shadcn/ui Chart) | Tren callback harian, delivery success rate, perbandingan volume TK vs BLU |
| Tiptap (`@tiptap/react`, `@tiptap/starter-kit`) | Catatan insiden/SOP DLQ, catatan eskalasi fallback, dokumentasi internal admin |

## 7. Checklist Validasi

- [ ] `npx tsc --noEmit` lulus.
- [ ] `npm run lint` lulus.
- [ ] `npm run build` lulus.
- [ ] Tidak ada `drizzle-orm` yang diimpor di `app/`, `lib/`, atau `components/`.
- [ ] Tidak ada SQL di `components/**` atau `page.tsx`.
- [ ] Semua query runtime terparameterisasi.
- [ ] Setiap model baru memiliki `lib/db/queries/{model}.ts` dan `app/api/{model}/route.ts`.
- [ ] Perubahan skema memiliki file migrasi.
- [ ] Seed idempotent: dijalankan dua kali menghasilkan data yang sama.
- [ ] Tidak ada secret di kode, database, atau log.
- [ ] Endpoint admin dilindungi `requireAdmin`.
- [ ] Halaman admin dirender SSR dan tidak bergantung pada SPA.
- [ ] Tabel besar memakai cursor pagination.
