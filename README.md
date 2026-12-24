# Payment Callback Orchestrator

Satu URL callback Midtrans untuk `teladankids.com` (`TK-`) dan `bisnislevelup.id` (`BLU-`), lengkap dengan Admin Panel single-role.

## Stack

- Next.js App Router (SSR)
- Neon Serverless PostgreSQL + raw SQL terparameterisasi
- shadcn/ui, Recharts, dnd-kit, Tiptap, PDF, XLSX
- Deploy: Vercel + Neon

## Setup lokal

1. Salin `.env.example` menjadi `.env.local` dan isi secret.
2. `npm install`
3. `npm run db:migrate`
4. `npm run db:seed`
5. `npm run dev`

Login memakai `ADMIN_EMAIL` + `ADMIN_PASSWORD` atau `ADMIN_PASSWORD_HASH`.

## Endpoint penting

- Publik Midtrans: `POST /v1/callbacks/midtrans`
- Health: `GET /api/health`
- Worker cron: `GET /api/worker/deliver` dengan `Authorization: Bearer $CRON_SECRET`
- Admin Panel: `/admin`

## Skrip

- `npm run db:migrate` — jalankan DDL
- `npm run db:seed` — seed idempotent
- `npx tsc --noEmit`
- `npm run build`
