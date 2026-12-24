import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { buildWorkbook } from "@/lib/exports/xlsx/workbook";
import { listPaymentTransactions } from "@/lib/db/queries/payment-transactions";
import { listAuditLogs } from "@/lib/db/queries/replay-audit-logs";
import { listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { formatWib } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const kind = req.nextUrl.searchParams.get("kind") ?? "transactions";
    if (!["transactions", "audit", "dlq"].includes(kind)) return jsonError("invalid_kind", 400);

    const sheets = [];
    if (kind === "transactions" || kind === "dlq") {
      const txs = await listPaymentTransactions({
        platform: null,
        vendor: null,
        status: null,
        delivery_status: null,
        q: null,
        from: null,
        to: null,
        limit: 500,
        cursor: null,
      });
      sheets.push({
        name: "Transaksi",
        columns: ["order_id", "platform", "status", "amount", "delivery"],
        rows: txs.map((item) => [
          item.order_id,
          item.platform_code,
          item.normalized_status,
          item.gross_amount,
          item.delivery_status,
        ]),
      });
    }
    if (kind === "dlq" || kind === "transactions") {
      const jobs = await listDeliveryJobs({
        status: kind === "dlq" ? "dead" : null,
        statuses: null,
        platform: null,
        q: null,
        from: null,
        to: null,
        retryCenter: kind === "dlq",
        limit: 500,
        cursor: null,
      });
      sheets.push({
        name: "Delivery",
        columns: ["order_id", "platform", "status", "attempts", "http", "error"],
        rows: jobs.map((item) => [
          item.order_id,
          item.platform_code,
          item.status,
          item.attempt_count,
          item.last_http_status,
          item.last_error,
        ]),
      });
    }
    if (kind === "audit") {
      const logs = await listAuditLogs({
        action: null,
        platform: null,
        batch_id: null,
        from: null,
        to: null,
        limit: 500,
        cursor: null,
      });
      sheets.push({
        name: "Audit",
        columns: ["waktu_wib", "aksi", "aktor", "order_id", "alasan"],
        rows: logs.map((item) => [
          formatWib(item.created_at),
          item.action,
          item.actor_id,
          item.order_id,
          item.reason,
        ]),
      });
    }

    const buffer = await buildWorkbook(sheets);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${kind}.xlsx"`,
      },
    });
  });
}
