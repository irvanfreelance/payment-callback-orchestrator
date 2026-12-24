import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { getAdminNote, upsertAdminNote } from "@/lib/db/queries/admin-settings";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  return NextResponse.json(await getAdminNote("dlq-sop"));
}

export async function PATCH(request: NextRequest) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const body = z.object({ content: z.record(z.string(), z.unknown()) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest();
  const note = await upsertAdminNote("dlq-sop", "SOP penanganan DLQ", body.data.content);
  return NextResponse.json(note);
}
