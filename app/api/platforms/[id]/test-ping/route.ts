import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getPlatformById, insertHealthCheck } from "@/lib/db/queries/platforms";
import { pingPlatform } from "@/lib/services/delivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async () => {
      const { id } = await ctx.params;
      const platform = await getPlatformById(id);
      if (!platform) return jsonError("not_found", 404);
      const result = await pingPlatform(id);
      await insertHealthCheck({
        platform_id: id,
        http_status: result.http_status,
        duration_ms: result.duration_ms,
        succeeded: result.succeeded,
        error_message: result.error,
      });
      return NextResponse.json(result);
    },
    true,
  );
}
