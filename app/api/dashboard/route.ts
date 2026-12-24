import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { loadDashboard, loadNavCounts } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const [dashboard, counts] = await Promise.all([loadDashboard(), loadNavCounts()]);
  return NextResponse.json({ dashboard, counts });
}
