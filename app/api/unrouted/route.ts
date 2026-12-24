import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { listUnroutedCallbacks } from "@/lib/db/queries/inbound-callbacks";
import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const cursor = decodeCursor(req.nextUrl.searchParams.get("cursor"));
    const limit = 25;
    const rows = await listUnroutedCallbacks(limit + 1, cursor);
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    return NextResponse.json({
      items,
      next_cursor: hasMore && last ? encodeCursor({ createdAt: String(last.received_at), id: last.id }) : null,
    });
  });
}
