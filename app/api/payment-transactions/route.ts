import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { listPaymentTransactions } from "@/lib/db/queries/payment-transactions";
import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  platform: z.string().nullable(),
  vendor: z.string().nullable(),
  status: z.string().nullable(),
  delivery_status: z.string().nullable(),
  q: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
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
      delivery_status: sp.get("delivery_status"),
      q: sp.get("q"),
      from: sp.get("from"),
      to: sp.get("to"),
      limit: sp.get("limit") ?? undefined,
      cursor: sp.get("cursor"),
    });
    if (!parsed.success) return jsonError("invalid_query", 400);
    const { limit, cursor, ...filters } = parsed.data;
    const rows = await listPaymentTransactions({
      ...filters,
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
