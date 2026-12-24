import { NextRequest, NextResponse } from "next/server";
import { requireCron } from "@/lib/api/admin";
import { handleRouteError, jsonError } from "@/lib/http";
import { runDeliveryWorker } from "@/lib/services/delivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: NextRequest) {
  if (!requireCron(req)) return jsonError("unauthorized", 401);
  try {
    const result = await runDeliveryWorker(`cron-${Date.now()}`, 20);
    return NextResponse.json({ ok: true, ...result });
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
