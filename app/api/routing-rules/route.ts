import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { insertRoutingRule, listRoutingRules, updateRoutingPriorities, updateRoutingRule } from "@/lib/db/queries/routing-rules";
import { cacheInvalidate } from "@/lib/cache";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ items: await listRoutingRules() });
}

export async function POST(request: NextRequest) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const body = z
    .object({
      platform_id: z.string().uuid(),
      match_type: z.enum(["exact", "prefix", "regex"]),
      pattern: z.string().min(1).max(200),
      priority: z.number().int().min(0).default(100),
      description: z.string().max(255).optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest();
  if (body.data.match_type === "regex" && !body.data.pattern.startsWith("^")) {
    return badRequest("regex_must_be_anchored");
  }
  const item = await insertRoutingRule(body.data);
  cacheInvalidate();
  return NextResponse.json(item, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const body = z
    .object({
      items: z.array(z.object({ id: z.string().uuid(), priority: z.number().int().min(0) })).optional(),
      id: z.string().uuid().optional(),
      is_active: z.boolean().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest();
  if (body.data.items) await updateRoutingPriorities(body.data.items);
  if (body.data.id) await updateRoutingRule(body.data.id, { is_active: body.data.is_active });
  cacheInvalidate();
  return NextResponse.json({ ok: true });
}
