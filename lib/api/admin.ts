import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin, requireAdmin } from "@/lib/security/session";
import { handleRouteError, jsonError } from "@/lib/http";

export async function withAdmin(
  req: NextRequest,
  handler: (ctx: { actorId: string }) => Promise<NextResponse>,
  mutate = false,
): Promise<NextResponse> {
  try {
    const auth = await requireAdmin(req);
    if (!auth.ok) return jsonError("unauthorized", 401);
    if (mutate && !assertSameOrigin(req)) return jsonError("csrf_rejected", 403);
    return await handler({ actorId: auth.actorId });
  } catch (err) {
    return handleRouteError(err);
  }
}

export function requireCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization");
  return header === `Bearer ${secret}`;
}
