import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import { ReportDocument } from "@/lib/exports/pdf/report";
import { listPaymentTransactions } from "@/lib/db/queries/payment-transactions";
import { listAuditLogs } from "@/lib/db/queries/replay-audit-logs";
import { listDeliveryJobs } from "@/lib/db/queries/delivery-jobs";
import { formatWib } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return withAdmin(req, async () => {
    const kind = req.nextUrl.searchParams.get("kind") ?? "transactions";
    let title = "Laporan";
    let columns: string[] = [];
    let rows: string[][] = [];

    if (kind === "transactions") {
      title = "Laporan Transaksi";
      columns = ["Order ID", "Platform", "Status", "Nominal", "Delivery"];
      const items = await listPaymentTransactions({
        platform: req.nextUrl.searchParams.get("platform"),
        vendor: null,
        status: req.nextUrl.searchParams.get("status"),
        delivery_status: null,
        q: req.nextUrl.searchParams.get("q"),
        from: null,
        to: null,
        limit: 200,
        cursor: null,
      });
      rows = items.map((item) => [
        item.order_id,
        item.platform_code ?? "-",
        item.normalized_status,
        item.gross_amount,
        item.delivery_status ?? "-",
      ]);
    } else if (kind === "audit") {
      title = "Laporan Audit & Replay";
      columns = ["Waktu", "Aksi", "Aktor", "Order", "Alasan"];
      const items = await listAuditLogs({
        action: null,
        platform: null,
        batch_id: null,
        from: null,
        to: null,
        limit: 200,
        cursor: null,
      });
      rows = items.map((item) => [
        formatWib(item.created_at),
        item.action,
        item.actor_id,
        item.order_id ?? "-",
        item.reason,
      ]);
    } else if (kind === "dlq") {
      title = "Laporan DLQ";
      columns = ["Order ID", "Platform", "Attempt", "HTTP", "Error"];
      const items = await listDeliveryJobs({
        status: "dead",
        statuses: null,
        platform: null,
        q: null,
        from: null,
        to: null,
        retryCenter: false,
        limit: 200,
        cursor: null,
      });
      rows = items.map((item) => [
        item.order_id,
        item.platform_code,
        `${item.attempt_count}/${item.max_attempts}`,
        String(item.last_http_status ?? "-"),
        item.last_error ?? "-",
      ]);
    } else {
      return jsonError("invalid_kind", 400);
    }

    const buffer = await renderToBuffer(
      ReportDocument({
        title,
        subtitle: `Diekspor ${formatWib(new Date())} WIB`,
        columns,
        rows,
      }),
    );
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${kind}.pdf"`,
      },
    });
  });
}
