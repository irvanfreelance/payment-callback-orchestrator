import { NextRequest, NextResponse } from "next/server";
import { requireCron } from "@/lib/api/http";
import { listPlatforms, savePlatformHealth } from "@/lib/db/queries/platforms";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!requireCron(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const platforms = await listPlatforms();
  const results = [];
  for (const platform of platforms) {
    const started = Date.now();
    let status = 0;
    try {
      const response = await fetch(platform.webhook_url, { method: "HEAD", redirect: "manual" });
      status = response.status;
    } catch {
      status = 0;
    }
    const health = {
      status: status >= 200 && status < 500 ? "healthy" : status === 0 ? "down" : "degraded",
      http_status: status,
      duration_ms: Date.now() - started,
      checked_at: new Date().toISOString(),
    };
    await savePlatformHealth(platform.id, health);
    results.push({ code: platform.code, ...health });
  }
  return NextResponse.json({ results });
}
