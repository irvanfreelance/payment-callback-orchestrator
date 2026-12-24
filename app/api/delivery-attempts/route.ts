import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listAttemptsForJob, listDeliveryAttempts } from "@/lib/db/queries/delivery-attempts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const jobId = request.nextUrl.searchParams.get("job_id");
  const items = jobId ? await listAttemptsForJob(jobId) : await listDeliveryAttempts();
  return NextResponse.json({ items });
}
