import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { testRouting } from "@/lib/services/routing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  order_id: z.string().min(1).max(64),
  vendor_code: z.string().default("midtrans"),
});

export async function POST(req: NextRequest) {
  return withAdmin(req, async () => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError("invalid_body", 400);
    return NextResponse.json(await testRouting(parsed.data.order_id, parsed.data.vendor_code));
  });
}
