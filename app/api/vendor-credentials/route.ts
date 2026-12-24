import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { insertVendorCredential, listVendorCredentials } from "@/lib/db/queries/vendor-credentials";
import { isValidSecretRef, secretStatus } from "@/lib/security/secrets";
import { cacheInvalidate } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Create = z.object({
  vendor_id: z.string().uuid(),
  platform_id: z.string().uuid().nullable().optional(),
  environment: z.enum(["sandbox", "production"]),
  label: z.string().min(2).max(120),
  merchant_identifier: z.string().max(64).nullable().optional(),
  secret_ref: z.string(),
  is_active: z.boolean().default(true),
  is_default: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const items = (await listVendorCredentials()).map((row) => ({
      ...row,
      secret_status: secretStatus(row.secret_ref),
    }));
    return NextResponse.json({ items });
  });
}

export async function POST(req: NextRequest) {
  return withAdmin(
    req,
    async () => {
      const parsed = Create.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (!isValidSecretRef(parsed.data.secret_ref)) return jsonError("invalid_secret_ref", 400);
      const item = await insertVendorCredential({
        ...parsed.data,
        platform_id: parsed.data.platform_id ?? null,
        merchant_identifier: parsed.data.merchant_identifier ?? null,
      });
      cacheInvalidate("creds");
      return NextResponse.json({ item: { ...item, secret_status: secretStatus(item.secret_ref) } }, { status: 201 });
    },
    true,
  );
}
