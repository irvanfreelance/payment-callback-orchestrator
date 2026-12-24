import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listTransactionsForExport } from "@/lib/db/queries/payment-transactions";
import { listAuditLogsForExport } from "@/lib/db/queries/replay-audit-logs";
import { listRetryCenterJobs } from "@/lib/db/queries/delivery-jobs";
import { workbookToBuffer } from "@/lib/exports/xlsx";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const kind = request.nextUrl.searchParams.get("kind") ?? "transactions";
  let buffer: Buffer;
  if (kind === "audit") {
    const rows = await listAuditLogsForExport();
    buffer = await workbookToBuffer([
      {
        name: "Audit",
        columns: ["Waktu", "Aksi", "Aktor", "Order", "Alasan"],
        rows: rows.map((row) => [row.created_at, row.action, row.actor_id, row.order_id, row.reason]),
      },
    ]);
  } else if (kind === "dlq") {
    const rows = await listRetryCenterJobs();
    buffer = await workbookToBuffer([
      {
        name: "DLQ",
        columns: ["Order", "Platform", "Status", "Attempt", "Error"],
        rows: rows.map((row) => [row.order_id, row.platform_code, row.status, row.attempt_count, row.last_error]),
      },
    ]);
  } else {
    const rows = await listTransactionsForExport();
    buffer = await workbookToBuffer([
      {
        name: "Transaksi",
        columns: ["Order", "Platform", "Status", "Nominal", "Delivery"],
        rows: rows.map((row) => [row.order_id, row.platform_code, row.normalized_status, row.gross_amount, row.delivery_status]),
      },
    ]);
  }
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${kind}.xlsx"`,
    },
  });
}
