import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getPaymentVendorById, updatePaymentVendor } from "@/lib/db/queries/payment-vendors";
import { cacheInvalidate } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Patch = z.object({
  name: z.string().min(2).max(120).optional(),
  adapter_key: z.string().min(2).max(64).optional(),
  is_active: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await ctx.params;
    const item = await getPaymentVendorById(id);
    if (!item) return jsonError("not_found", 404);
    return NextResponse.json({ item });
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async () => {
      const { id } = await ctx.params;
      const parsed = Patch.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      const item = await updatePaymentVendor(id, parsed.data);
      if (!item) return jsonError("not_found", 404);
      cacheInvalidate("vendor");
      return NextResponse.json({ item });
    },
    true,
  );
}
