import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError, clientIp } from "@/lib/http";
import { retryDeliveryJob } from "@/lib/services/admin-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  reason: z.string().trim().min(3).max(500),
  reset_attempts: z.boolean().optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async ({ actorId }) => {
      const { id } = await ctx.params;
      if (!z.string().uuid().safeParse(id).success) return jsonError("invalid_id", 400);
      const body = Body.safeParse(await req.json().catch(() => null));
      if (!body.success) return jsonError("reason_required", 400);
      const result = await retryDeliveryJob({
        jobId: id,
        reason: body.data.reason,
        actorId,
        resetAttempts: body.data.reset_attempts,
        ip: clientIp(req.headers),
      });
      if (!result.updated) return jsonError(result.error, result.error === "not_found" ? 404 : 409);
      return NextResponse.json(result);
    },
    true,
  );
}
