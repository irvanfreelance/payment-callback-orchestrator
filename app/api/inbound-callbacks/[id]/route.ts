import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getInboundCallbackById } from "@/lib/db/queries/inbound-callbacks";
import { maskHeaders, maskPayload } from "@/lib/http";
import { listJobsForTransaction } from "@/lib/db/queries/delivery-jobs";
import { listAttemptsForTransaction } from "@/lib/db/queries/delivery-attempts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await ctx.params;
    const item = await getInboundCallbackById(id);
    if (!item) return jsonError("not_found", 404);
    const jobs = item.payment_transaction_id ? await listJobsForTransaction(item.payment_transaction_id) : [];
    const attempts = item.payment_transaction_id
      ? await listAttemptsForTransaction(item.payment_transaction_id)
      : [];
    return NextResponse.json({
      item: {
        ...item,
        raw_headers: maskHeaders(item.raw_headers),
        raw_payload: maskPayload(item.raw_payload),
      },
      jobs,
      attempts,
    });
  });
}
