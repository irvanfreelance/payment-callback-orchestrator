import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { updateRoutingRule } from "@/lib/db/queries/routing-rules";
import { cacheInvalidate } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Patch = z.object({
  platform_id: z.string().uuid().optional(),
  match_type: z.enum(["exact", "prefix", "regex"]).optional(),
  pattern: z.string().min(1).max(200).optional(),
  priority: z.number().int().min(0).optional(),
  is_active: z.boolean().optional(),
  description: z.string().max(255).nullable().optional(),
});

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async () => {
      const { id } = await ctx.params;
      const parsed = Patch.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (parsed.data.match_type === "regex" && parsed.data.pattern && !parsed.data.pattern.startsWith("^")) {
        return jsonError("regex_must_be_anchored", 400);
      }
      const item = await updateRoutingRule(id, parsed.data);
      if (!item) return jsonError("not_found", 404);
      cacheInvalidate("rules");
      return NextResponse.json({ item });
    },
    true,
  );
}
