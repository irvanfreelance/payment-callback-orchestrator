import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { listAlertSettings, updateAlertSetting } from "@/lib/db/queries/admin-settings";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ items: await listAlertSettings() });
}

export async function PATCH(request: NextRequest) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const body = z
    .object({
      channel: z.enum(["whatsapp", "telegram", "email"]),
      is_enabled: z.boolean().optional(),
      trigger_dlq: z.boolean().optional(),
      trigger_invalid_signature: z.boolean().optional(),
      trigger_unrouted: z.boolean().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest();
  const item = await updateAlertSetting(body.data.channel, body.data);
  return NextResponse.json(item);
}
