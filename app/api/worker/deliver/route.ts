import { NextRequest, NextResponse } from "next/server";
import { requireCron } from "@/lib/api/http";
import { deliverClaimedJobs } from "@/lib/services/delivery";

export const dynamic = "force-dynamic";

async function run(request: NextRequest) {
  if (!requireCron(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await deliverClaimedJobs(`cron-${process.pid}`, 20);
  return NextResponse.json(result);
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
