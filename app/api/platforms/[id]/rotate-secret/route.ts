import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { getPlatformById, updatePlatform } from "@/lib/db/queries/platforms";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const platform = await getPlatformById(id);
  if (!platform) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await updatePlatform(id, { previous_webhook_secret_ref: platform.webhook_secret_ref });
  return NextResponse.json({
    ok: true,
    webhook_secret_ref: platform.webhook_secret_ref,
    previous_webhook_secret_ref: platform.webhook_secret_ref,
    note: "Nilai secret tetap di environment variable. Perbarui env lalu biarkan previous aktif selama transisi.",
  });
}
