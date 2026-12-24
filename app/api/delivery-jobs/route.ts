import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";
import { parseLimit } from "@/lib/api/params";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const sp = request.nextUrl.searchParams;
  const status = sp.get("status");
  const limit = parseLimit(sp.get("limit"));
  const cursor = sp.get("cursor") ? decodeCursor(sp.get("cursor")!) : null;
  const rows = await listDeliveryJobs({
    statuses: status ? status.split(",") : null,
    platformCode: sp.get("platform"),
    orderId: sp.get("order_id"),
    limit: limit + 1,
    cursorCreatedAt: cursor?.createdAt ?? null,
    cursorId: cursor?.id ?? null,
  });
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return NextResponse.json({
    items,
    next_cursor: hasMore && last ? encodeCursor({ createdAt: last.created_at, id: last.id }) : null,
  });
}
