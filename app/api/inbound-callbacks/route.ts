import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { listInboundCallbacks } from "@/lib/db/queries/inbound-callbacks";
import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";
import { maskHeaders, maskPayload } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  platform: z.string().nullable(),
  vendor: z.string().nullable(),
  status: z.string().nullable(),
  q: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  routing_status: z.string().nullable(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().nullable(),
});

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const sp = req.nextUrl.searchParams;
    const parsed = QuerySchema.safeParse({
      platform: sp.get("platform"),
      vendor: sp.get("vendor"),
      status: sp.get("status"),
      q: sp.get("q"),
      from: sp.get("from"),
      to: sp.get("to"),
      routing_status: sp.get("routing_status"),
      limit: sp.get("limit") ?? undefined,
      cursor: sp.get("cursor"),
    });
    if (!parsed.success) return jsonError("invalid_query", 400);
    const { limit, cursor, ...filters } = parsed.data;
    const rows = await listInboundCallbacks({
      ...filters,
      limit: limit + 1,
      cursor: decodeCursor(cursor),
    });
    const hasMore = rows.length > limit;
    const items = (hasMore ? rows.slice(0, limit) : rows).map((row) => ({
      ...row,
      raw_headers: maskHeaders(row.raw_headers),
      raw_payload: maskPayload(row.raw_payload),
    }));
    const last = items[items.length - 1];
    return NextResponse.json({
      items,
      next_cursor: hasMore && last ? encodeCursor({ createdAt: String(last.received_at), id: last.id }) : null,
    });
  });
}
