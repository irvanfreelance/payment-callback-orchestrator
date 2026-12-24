import { after } from "next/server";
import { handleInboundCallback } from "@/lib/services/inbound";
import { deliverClaimedJobs } from "@/lib/services/delivery";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ vendor_code: string }> },
) {
  const { vendor_code } = await context.params;
  const rawBody = await request.text();
  const result = await handleInboundCallback({
    vendorCode: vendor_code,
    rawBody,
    contentType: request.headers.get("content-type") ?? "application/json",
    headers: request.headers,
  });

  if (result.status === 200) {
    after(() => {
      void deliverClaimedJobs("inbound-after", 5);
    });
  }

  return Response.json(result.body, { status: result.status });
}
