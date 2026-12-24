import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { fallbackDeliveryJob } from "@/lib/services/delivery";
import { cacheInvalidate } from "@/lib/cache";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = z.object({ reason: z.string().trim().min(3).max(500) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("reason_required");
  const result = await fallbackDeliveryJob({ jobId: id, reason: body.data.reason, actorId: auth.actorId });
  if (!result.updated) return NextResponse.json({ error: "not_fallbackable" }, { status: 409 });
  cacheInvalidate("dashboard");
  return NextResponse.json(result);
}
