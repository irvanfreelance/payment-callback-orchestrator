import { listActiveRoutingRules, resolveRoutingRule } from "@/lib/db/queries/routing-rules";
import { getPaymentVendorByCode } from "@/lib/db/queries/payment-vendors";

export async function testRouting(orderId: string, vendorCode = "midtrans") {
  const vendor = await getPaymentVendorByCode(vendorCode);
  const vendorId = vendor?.id ?? null;
  const evaluated = await listActiveRoutingRules(vendorId);
  const matched = vendorId ? await resolveRoutingRule(orderId, vendorId) : null;
  return {
    order_id: orderId,
    matched: Boolean(matched),
    platform_code: matched?.platform_code ?? null,
    platform_name: matched?.platform_name ?? null,
    rule: matched
      ? {
          id: matched.id,
          match_type: matched.match_type,
          pattern: matched.pattern,
          priority: matched.priority,
        }
      : null,
    evaluated: evaluated.map((rule) => ({
      id: rule.id,
      match_type: rule.match_type,
      pattern: rule.pattern,
      platform_code: rule.platform_code,
      priority: rule.priority,
    })),
    result: matched ? "routed" : "unrouted",
  };
}
