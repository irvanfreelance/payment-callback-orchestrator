import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { insertPaymentVendor, listPaymentVendors } from "@/lib/db/queries/payment-vendors";
import { cacheInvalidate } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Create = z.object({
  code: z.string().regex(/^[a-z][a-z0-9_]{1,31}$/),
  name: z.string().min(2).max(120),
  adapter_key: z.string().min(2).max(64),
  is_active: z.boolean().default(false),
  config: z.record(z.string(), z.unknown()).default({}),
});

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => NextResponse.json({ items: await listPaymentVendors() }));
}

export async function POST(req: NextRequest) {
  return withAdmin(
    req,
    async () => {
      const parsed = Create.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      const item = await insertPaymentVendor(parsed.data);
      cacheInvalidate("vendor");
      return NextResponse.json({ item }, { status: 201 });
    },
    true,
  );
}
