import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError, clientIp } from "@/lib/http";
import { fallbackDeliveryJob } from "@/lib/services/admin-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ reason: z.string().trim().min(3).max(500) });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async ({ actorId }) => {
      const { id } = await ctx.params;
      const body = Body.safeParse(await req.json().catch(() => null));
      if (!body.success) return jsonError("reason_required", 400);
      const result = await fallbackDeliveryJob({
        jobId: id,
        reason: body.data.reason,
        actorId,
        ip: clientIp(req.headers),
      });
      if (!result.updated) return jsonError(result.error, result.error === "not_found" ? 404 : 409);
      return NextResponse.json(result);
    },
    true,
  );
}
