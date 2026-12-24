import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { getPlatformById, updatePlatform } from "@/lib/db/queries/platforms";
import { cacheInvalidate } from "@/lib/cache";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const item = await getPlatformById(id);
  if (!item) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(item);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = z
    .object({
      webhook_url: z.string().url().startsWith("https://").optional(),
      notify_pending: z.boolean().optional(),
      is_active: z.boolean().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest();
  const item = await updatePlatform(id, body.data);
  cacheInvalidate();
  return NextResponse.json(item);
}
