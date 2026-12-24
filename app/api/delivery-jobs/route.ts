import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  status: z.string().nullable(),
  platform: z.string().nullable(),
  q: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  retry_center: z.string().nullable(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().nullable(),
});

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const sp = req.nextUrl.searchParams;
    const parsed = QuerySchema.safeParse({
      status: sp.get("status"),
      platform: sp.get("platform"),
      q: sp.get("q"),
      from: sp.get("from"),
      to: sp.get("to"),
      retry_center: sp.get("retry_center"),
      limit: sp.get("limit") ?? undefined,
      cursor: sp.get("cursor"),
    });
    if (!parsed.success) return jsonError("invalid_query", 400);
    const { limit, cursor, retry_center, ...filters } = parsed.data;
    const rows = await listDeliveryJobs({
      status: filters.status,
      statuses: null,
      platform: filters.platform,
      q: filters.q,
      from: filters.from,
      to: filters.to,
      retryCenter: retry_center === "1",
      limit: limit + 1,
      cursor: decodeCursor(cursor),
    });
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    return NextResponse.json({
      items,
      next_cursor: hasMore && last ? encodeCursor({ createdAt: String(last.created_at), id: last.id }) : null,
    });
  });
}
