import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { listDeliveryAttempts } from "@/lib/db/queries/delivery-attempts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const jobId = req.nextUrl.searchParams.get("job_id");
    const items = await listDeliveryAttempts(jobId, 100);
    return NextResponse.json({ items });
  });
}
