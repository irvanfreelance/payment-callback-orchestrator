import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { getPaymentVendorByCode } from "@/lib/db/queries/payment-vendors";
import { listActiveRoutingRules, resolveRoutingRule } from "@/lib/db/queries/routing-rules";
import { ORDER_ID_MAX_LENGTH } from "@/lib/vendors/order-id";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const body = z.object({ order_id: z.string().min(1).max(ORDER_ID_MAX_LENGTH) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest();
  const vendor = await getPaymentVendorByCode("midtrans");
  if (!vendor) return NextResponse.json({ error: "vendor_missing" }, { status: 500 });
  const evaluated = await listActiveRoutingRules(vendor.id);
  const matched = await resolveRoutingRule(body.data.order_id, vendor.id);
  return NextResponse.json({
    order_id: body.data.order_id,
    matched: matched
      ? {
          platform_code: matched.platform_code,
          platform_domain: matched.platform_domain,
          match_type: matched.match_type,
          pattern: matched.pattern,
          rule_id: matched.id,
        }
      : null,
    evaluated: evaluated.map((rule) => ({
      id: rule.id,
      match_type: rule.match_type,
      pattern: rule.pattern,
      platform_code: rule.platform_code,
      priority: rule.priority,
    })),
  });
}
