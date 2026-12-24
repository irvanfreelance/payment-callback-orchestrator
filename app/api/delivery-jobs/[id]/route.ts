import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getDeliveryJobById } from "@/lib/db/queries/delivery-jobs";
import { listDeliveryAttempts } from "@/lib/db/queries/delivery-attempts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await ctx.params;
    const item = await getDeliveryJobById(id);
    if (!item) return jsonError("not_found", 404);
    const attempts = await listDeliveryAttempts(id, 50);
    return NextResponse.json({ item, attempts });
  });
}
