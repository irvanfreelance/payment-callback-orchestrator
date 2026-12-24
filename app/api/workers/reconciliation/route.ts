import { NextRequest, NextResponse } from "next/server";
import { requireCron } from "@/lib/api/admin";
import { handleRouteError, jsonError } from "@/lib/http";
import { listStalePendingTransactions } from "@/lib/db/queries/payment-transactions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: NextRequest) {
  if (!requireCron(req)) return jsonError("unauthorized", 401);
  try {
    const stale = await listStalePendingTransactions(50);
    return NextResponse.json({
      ok: true,
      pending_stale: stale.length,
      note: "Reconciler mencatat transaksi PENDING yang menggantung. Pemanggilan Get Status Midtrans dapat diaktifkan setelah Server Key tersedia.",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
