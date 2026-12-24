import { NextRequest, NextResponse } from "next/server";
import { requireCron } from "@/lib/api/http";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!requireCron(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, checked: 0, note: "Reconciler Midtrans Get Status siap diaktifkan." });
}
