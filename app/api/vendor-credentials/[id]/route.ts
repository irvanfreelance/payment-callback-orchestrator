import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { getVendorCredentialById, updateVendorCredential } from "@/lib/db/queries/vendor-credentials";
import { isValidSecretRef, secretStatus } from "@/lib/security/secrets";
import { cacheInvalidate } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Patch = z.object({
  environment: z.enum(["sandbox", "production"]).optional(),
  label: z.string().min(2).max(120).optional(),
  merchant_identifier: z.string().max(64).nullable().optional(),
  secret_ref: z.string().optional(),
  is_active: z.boolean().optional(),
  is_default: z.boolean().optional(),
});

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await ctx.params;
    const item = await getVendorCredentialById(id);
    if (!item) return jsonError("not_found", 404);
    return NextResponse.json({ item: { ...item, secret_status: secretStatus(item.secret_ref) } });
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withAdmin(
    req,
    async () => {
      const { id } = await ctx.params;
      const parsed = Patch.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (parsed.data.secret_ref && !isValidSecretRef(parsed.data.secret_ref)) {
        return jsonError("invalid_secret_ref", 400);
      }
      const item = await updateVendorCredential(id, parsed.data);
      if (!item) return jsonError("not_found", 404);
      cacheInvalidate("creds");
      return NextResponse.json({ item: { ...item, secret_status: secretStatus(item.secret_ref) } });
    },
    true,
  );
}
