import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listVendorCredentials } from "@/lib/db/queries/vendor-credentials";
import { isSecretConfigured } from "@/lib/security/secrets";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const items = (await listVendorCredentials()).map((item) => ({
    ...item,
    secret_configured: isSecretConfigured(item.secret_ref),
  }));
  return NextResponse.json({ items });
}
