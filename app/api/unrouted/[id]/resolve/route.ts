import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError, clientIp } from "@/lib/http";
import { resolveUnrouted } from "@/lib/services/admin-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  platform_code: z.string().min(2).max(8),
  reason: z.string().trim().min(3).max(500),
  create_prefix_rule: z.boolean().optional(),
  prefix: z.string().max(32).nullable().optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async ({ actorId }) => {
      const { id } = await ctx.params;
      const body = Body.safeParse(await req.json().catch(() => null));
      if (!body.success) return jsonError("invalid_body", 400);
      const result = await resolveUnrouted({
        callbackId: id,
        platformCode: body.data.platform_code,
        reason: body.data.reason,
        actorId,
        createPrefixRule: body.data.create_prefix_rule,
        prefix: body.data.prefix,
        ip: clientIp(req.headers),
      });
      if (!result.ok) return jsonError(result.error, 409);
      return NextResponse.json(result);
    },
    true,
  );
}
