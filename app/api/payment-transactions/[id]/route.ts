import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getPaymentTransactionById } from "@/lib/db/queries/payment-transactions";
import { listJobsForTransaction } from "@/lib/db/queries/delivery-jobs";
import { listAttemptsForTransaction } from "@/lib/db/queries/delivery-attempts";
import { listInboundCallbacks } from "@/lib/db/queries/inbound-callbacks";
import { maskHeaders, maskPayload } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await ctx.params;
    const item = await getPaymentTransactionById(id);
    if (!item) return jsonError("not_found", 404);
    const [jobs, attempts, callbacks] = await Promise.all([
      listJobsForTransaction(item.id),
      listAttemptsForTransaction(item.id),
      listInboundCallbacks({
        platform: null,
        vendor: null,
        status: null,
        q: item.order_id,
        from: null,
        to: null,
        routing_status: null,
        limit: 50,
        cursor: null,
      }),
    ]);
    return NextResponse.json({
      item,
      jobs,
      attempts,
      callbacks: callbacks
        .filter((cb) => cb.order_id === item.order_id)
        .map((cb) => ({
          ...cb,
          raw_headers: maskHeaders(cb.raw_headers),
          raw_payload: maskPayload(cb.raw_payload),
        })),
    });
  });
}
