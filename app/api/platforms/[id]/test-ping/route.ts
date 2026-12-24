import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { getPlatformById, savePlatformHealth } from "@/lib/db/queries/platforms";
import { signOutboundPayload } from "@/lib/security/hmac";
import { resolveSecret } from "@/lib/security/secrets";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const platform = await getPlatformById(id);
  if (!platform) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const rawBody = JSON.stringify({ event_type: "ping", platform: platform.code, sent_at: new Date().toISOString() });
  const timestamp = String(Math.floor(Date.now() / 1000));
  let signature = "v1=missing_secret";
  try {
    signature = signOutboundPayload(resolveSecret(platform.webhook_secret_ref), timestamp, rawBody);
  } catch {
    // Tetap kirim ping agar admin melihat kegagalan secret/jaringan.
  }

  const started = Date.now();
  let status = 0;
  let ok = false;
  try {
    const response = await fetch(platform.webhook_url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Orchestrator-Event-Id": crypto.randomUUID(),
        "X-Orchestrator-Timestamp": timestamp,
        "X-Orchestrator-Signature": signature,
        "User-Agent": "PaymentOrchestrator/1.0",
      },
      body: rawBody,
      redirect: "manual",
    });
    status = response.status;
    ok = response.ok;
  } catch {
    status = 0;
  }
  const duration_ms = Date.now() - started;
  const health = {
    status: ok ? "healthy" : status === 0 ? "down" : "degraded",
    http_status: status,
    duration_ms,
    checked_at: new Date().toISOString(),
  };
  await savePlatformHealth(platform.id, health);
  return NextResponse.json(health);
}
