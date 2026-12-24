import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { getVendorCredentialById } from "@/lib/db/queries/vendor-credentials";
import { isSecretConfigured } from "@/lib/security/secrets";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const item = await getVendorCredentialById(id);
  if (!item) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ...item, secret_configured: isSecretConfigured(item.secret_ref) });
}
