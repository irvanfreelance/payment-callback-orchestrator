import { after, NextRequest, NextResponse } from "next/server";
import { handleInboundCallback } from "@/lib/services/inbound";
import { clientIp, handleRouteError } from "@/lib/http";
import { runDeliveryWorker } from "@/lib/services/delivery";
import { isDatabaseConfigured } from "@/lib/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ vendor_code: string }> },
) {
  const startedAt = Date.now();
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ status: "unavailable" }, { status: 503 });
    }
    const { vendor_code } = await ctx.params;
    const rawBody = await req.text();
    const result = await handleInboundCallback({
      vendorCode: vendor_code,
      rawBody,
      contentType: req.headers.get("content-type") ?? "application/json",
      headers: req.headers,
      sourceIp: clientIp(req.headers),
      startedAt,
    });

    if (result.status === 200) {
      after(() => {
        void runDeliveryWorker(`inbound-${vendor_code}`, 5);
      });
    }

    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    return handleRouteError(err);
  }
}
