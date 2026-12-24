import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import {
  insertRoutingRule,
  listRoutingRules,
  updateRoutingPriorities,
} from "@/lib/db/queries/routing-rules";
import { cacheInvalidate } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Create = z.object({
  platform_id: z.string().uuid(),
  vendor_id: z.string().uuid().nullable().optional(),
  match_type: z.enum(["exact", "prefix", "regex"]),
  pattern: z.string().min(1).max(200),
  priority: z.number().int().min(0).default(100),
  is_active: z.boolean().default(true),
  description: z.string().max(255).nullable().optional(),
});

const Reorder = z.object({
  items: z.array(z.object({ id: z.string().uuid(), priority: z.number().int().min(0) })).min(1),
});

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => NextResponse.json({ items: await listRoutingRules() }));
}

export async function POST(req: NextRequest) {
  return withAdmin(
    req,
    async () => {
      const parsed = Create.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (parsed.data.match_type === "regex" && !parsed.data.pattern.startsWith("^")) {
        return jsonError("regex_must_be_anchored", 400);
      }
      const item = await insertRoutingRule({
        ...parsed.data,
        vendor_id: parsed.data.vendor_id ?? null,
        description: parsed.data.description ?? null,
      });
      cacheInvalidate("rules");
      return NextResponse.json({ item }, { status: 201 });
    },
    true,
  );
}

export async function PATCH(req: NextRequest) {
  return withAdmin(
    req,
    async () => {
      const parsed = Reorder.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      await updateRoutingPriorities(parsed.data.items);
      cacheInvalidate("rules");
      return NextResponse.json({ ok: true });
    },
    true,
  );
}
