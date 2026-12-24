import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getPlatformById, updatePlatform } from "@/lib/db/queries/platforms";
import { isValidSecretRef } from "@/lib/security/secrets";
import { insertAuditLog } from "@/lib/db/queries/replay-audit-logs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  webhook_secret_ref: z.string(),
  reason: z.string().trim().min(3).max(500),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async ({ actorId }) => {
      const { id } = await ctx.params;
      const parsed = Body.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (!isValidSecretRef(parsed.data.webhook_secret_ref)) return jsonError("invalid_secret_ref", 400);
      const platform = await getPlatformById(id);
      if (!platform) return jsonError("not_found", 404);
      const item = await updatePlatform(id, {
        previous_webhook_secret_ref: platform.webhook_secret_ref,
        webhook_secret_ref: parsed.data.webhook_secret_ref,
      });
      await insertAuditLog({
        action: "reconcile",
        actor_type: "admin",
        actor_id: actorId,
        reason: parsed.data.reason,
        platform_id: id,
        payment_transaction_id: null,
        inbound_callback_id: null,
        delivery_job_id: null,
        previous_state: { webhook_secret_ref: platform.webhook_secret_ref },
        new_state: { webhook_secret_ref: parsed.data.webhook_secret_ref },
      }).catch(() => null);
      return NextResponse.json({ item });
    },
    true,
  );
}
