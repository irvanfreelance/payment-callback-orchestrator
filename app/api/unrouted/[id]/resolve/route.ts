import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { resolveUnrouted } from "@/lib/services/unrouted";
import { cacheInvalidate } from "@/lib/cache";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = z
    .object({
      platform_code: z.enum(["TK", "BLU"]),
      reason: z.string().trim().min(3).max(500),
      create_exact_rule: z.boolean().optional(),
      create_prefix_rule: z.boolean().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("reason_required");
  const result = await resolveUnrouted({
    callbackId: id,
    platformCode: body.data.platform_code,
    reason: body.data.reason,
    actorId: auth.actorId,
    createPrefixRule: Boolean(body.data.create_prefix_rule ?? body.data.create_exact_rule),
  });
  if (!result.ok) return NextResponse.json(result, { status: 409 });
  cacheInvalidate();
  return NextResponse.json(result);
}
