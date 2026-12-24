import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError, clientIp } from "@/lib/http";
import { bulkRetryDeliveryJobs } from "@/lib/services/admin-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  reason: z.string().trim().min(3).max(500),
  ids: z.array(z.string().uuid()).optional(),
  platform: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  return withAdmin(
    req,
    async ({ actorId }) => {
      const body = Body.safeParse(await req.json().catch(() => null));
      if (!body.success) return jsonError("reason_required", 400);
      const result = await bulkRetryDeliveryJobs({
        ids: body.data.ids,
        reason: body.data.reason,
        actorId,
        platform: body.data.platform ?? null,
        status: body.data.status ?? null,
        ip: clientIp(req.headers),
      });
      return NextResponse.json(result);
    },
    true,
  );
}
