# Payment Callback Orchestrator

Orchestrator callback payment gateway: satu URL Midtrans untuk banyak platform (`TK` / `BLU`), dengan Admin Panel single-role.

## Stack

- Next.js App Router (SSR)
- Vercel
- Neon Serverless PostgreSQL
- Raw SQL terparameterisasi (`@neondatabase/serverless`)
- Drizzle Kit hanya untuk migrasi/seed (bukan ORM runtime)
- shadcn/ui, Recharts, dnd-kit, Tiptap, PDF, XLSX

## Setup lokal

1. Salin environment:

```bash
cp .env.example .env.local
```

2. Isi `DATABASE_URL` (pooled) dan `DIRECT_URL` (direct) dari Neon, plus secret Midtrans/platform/admin.

3. Install, migrasi, seed:

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

4. Buka `http://localhost:3000/login`.

## Endpoint penting

- Publik Midtrans: `POST /v1/callbacks/midtrans` (rewrite ke `/api/callbacks/midtrans`)
- Worker cron: `GET/POST /api/worker/deliver` dengan `Authorization: Bearer $CRON_SECRET`
- Admin Panel: `/admin`

## Scripts

| Script | Fungsi |
|---|---|
| `npm run db:migrate` | Menjalankan SQL di `drizzle/migrations` |
| `npm run db:seed` | Seed idempotent (`ON CONFLICT DO NOTHING`) |
| `npm run build` | Build produksi |
| `npx tsc --noEmit` | Typecheck |

## Deploy Vercel + Neon

1. Hubungkan repository ke Vercel.
2. Set environment variables dari `.env.example`.
3. Jalankan migrasi memakai `DIRECT_URL` sebelum traffic production.
4. Seed master data. Seed skenario transaksi hanya untuk development/staging.
5. Daftarkan `https://<domain>/v1/callbacks/midtrans` di dashboard Midtrans.

## Dokumen

- `prd.md` kebutuhan produk
- `erd.md` skema PostgreSQL
- `trd.md` keputusan teknis
- `claude.md` / `agents.md` guardrail coding
