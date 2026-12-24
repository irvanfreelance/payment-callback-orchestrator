import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAdmin, badRequest } from "@/lib/api/http";
import { retryDeliveryJob } from "@/lib/services/delivery";
import { cacheInvalidate } from "@/lib/cache";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = guardAdmin(request, true);
  if (auth.error) return auth.error;
  const body = z
    .object({
      ids: z.array(z.string().uuid()).min(1).max(100),
      reason: z.string().trim().min(3).max(500),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("reason_required");
  const batchId = crypto.randomUUID();
  const results = [];
  for (const id of body.data.ids) {
    results.push(
      await retryDeliveryJob({
        jobId: id,
        reason: body.data.reason,
        actorId: auth.actorId,
        batchId,
        action: "batch_replay",
      }),
    );
  }
  cacheInvalidate("dashboard");
  return NextResponse.json({ batch_id: batchId, results });
}
