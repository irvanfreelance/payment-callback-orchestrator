import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listTransactionsForExport } from "@/lib/db/queries/payment-transactions";
import { listAuditLogsForExport } from "@/lib/db/queries/replay-audit-logs";
import { renderTablePdf } from "@/lib/exports/pdf";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  const kind = request.nextUrl.searchParams.get("kind") ?? "transactions";
  const buffer =
    kind === "audit"
      ? await renderTablePdf({
          title: "Laporan Audit Replay",
          columns: ["Aksi", "Aktor", "Order", "Alasan"],
          rows: (await listAuditLogsForExport()).map((row) => [row.action, row.actor_id, row.order_id ?? "-", row.reason]),
        })
      : await renderTablePdf({
          title: "Laporan Transaksi",
          columns: ["Order", "Platform", "Status", "Nominal"],
          rows: (await listTransactionsForExport()).map((row) => [
            row.order_id,
            row.platform_code ?? "-",
            row.normalized_status,
            row.gross_amount,
          ]),
        });
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${kind}.pdf"`,
    },
  });
}
