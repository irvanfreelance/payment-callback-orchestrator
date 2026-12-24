import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getPlatformById, updatePlatform } from "@/lib/db/queries/platforms";
import { isValidSecretRef, secretStatus } from "@/lib/security/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Patch = z.object({
  name: z.string().min(2).max(120).optional(),
  domain: z.string().min(3).max(255).optional(),
  webhook_url: z.string().url().startsWith("https://").optional(),
  webhook_secret_ref: z.string().optional(),
  delivery_timeout_ms: z.number().int().min(1000).max(60000).optional(),
  max_delivery_attempts: z.number().int().min(1).max(50).optional(),
  notify_pending: z.boolean().optional(),
  is_active: z.boolean().optional(),
});

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await ctx.params;
    const item = await getPlatformById(id);
    if (!item) return jsonError("not_found", 404);
    return NextResponse.json({ item: { ...item, secret_status: secretStatus(item.webhook_secret_ref) } });
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async () => {
      const { id } = await ctx.params;
      const parsed = Patch.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (parsed.data.webhook_secret_ref && !isValidSecretRef(parsed.data.webhook_secret_ref)) {
        return jsonError("invalid_secret_ref", 400);
      }
      const item = await updatePlatform(id, parsed.data);
      if (!item) return jsonError("not_found", 404);
      return NextResponse.json({ item });
    },
    true,
  );
}
