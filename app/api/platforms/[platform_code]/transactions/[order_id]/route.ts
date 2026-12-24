import { NextRequest, NextResponse } from "next/server";
import { getPaymentTransactionByOrderAndPlatform } from "@/lib/db/queries/payment-transactions";
import { handleRouteError, jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ platform_code: string; order_id: string }> },
) {
  try {
    const { platform_code, order_id } = await ctx.params;
    const auth = req.headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return jsonError("unauthorized", 401);
    const tx = await getPaymentTransactionByOrderAndPlatform(platform_code.toUpperCase(), order_id);
    if (!tx) return jsonError("not_found", 404);
    return NextResponse.json({
      order_id: tx.order_id,
      platform: tx.platform_code,
      status: tx.normalized_status,
      amount: tx.gross_amount,
      currency: tx.currency,
      payment_method: tx.payment_method,
      payment_channel: tx.payment_channel,
      paid_at: tx.paid_at,
      delivery: { status: tx.delivery_status },
      updated_at: tx.updated_at,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
