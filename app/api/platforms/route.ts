import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { insertPlatform, listPlatformHealth, listPlatforms } from "@/lib/db/queries/platforms";
import { isValidSecretRef, secretStatus } from "@/lib/security/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Create = z.object({
  code: z.string().regex(/^[A-Z0-9]{2,8}$/),
  name: z.string().min(2).max(120),
  domain: z.string().min(3).max(255),
  webhook_url: z.string().url().startsWith("https://"),
  webhook_secret_ref: z.string(),
  notify_pending: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const health = req.nextUrl.searchParams.get("health") === "1";
    if (health) return NextResponse.json({ items: await listPlatformHealth() });
    const items = (await listPlatforms()).map((row) => ({
      ...row,
      secret_status: secretStatus(row.webhook_secret_ref),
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
      if (!isValidSecretRef(parsed.data.webhook_secret_ref)) return jsonError("invalid_secret_ref", 400);
      const item = await insertPlatform(parsed.data);
      return NextResponse.json({ item }, { status: 201 });
    },
    true,
  );
}
