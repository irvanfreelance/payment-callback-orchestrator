import { NextRequest, NextResponse } from "next/server";
import { requireCron } from "@/lib/api/admin";
import { handleRouteError, jsonError } from "@/lib/http";
import { listPlatforms, insertHealthCheck } from "@/lib/db/queries/platforms";
import { pingPlatform } from "@/lib/services/delivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: NextRequest) {
  if (!requireCron(req)) return jsonError("unauthorized", 401);
  try {
    const platforms = await listPlatforms();
    const results = [];
    for (const platform of platforms.filter((p) => p.is_active)) {
      const ping = await pingPlatform(platform.id);
      await insertHealthCheck({
        platform_id: platform.id,
        http_status: ping.http_status,
        duration_ms: ping.duration_ms,
        succeeded: ping.succeeded,
        error_message: ping.error,
      });
      results.push({ code: platform.code, ...ping });
    }
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
