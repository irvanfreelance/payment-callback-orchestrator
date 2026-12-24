import { TransactionsClient } from "@/components/admin/transactions-client";
import { DbMissing } from "@/components/admin/app-shell";
import { ExportButtons } from "@/components/shared/export-buttons";
import { PageHeader } from "@/components/shared/page-header";
import { isDatabaseConfigured, loadInboundCallbackList, loadTransactions } from "@/lib/services/admin";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const items = isDatabaseConfigured() ? await loadTransactions({}) : [];
  const callbacks = isDatabaseConfigured() ? await loadInboundCallbackList() : [];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaksi & Callback"
        description="Cari order_id, filter platform/status, lalu buka inspector."
        actions={<ExportButtons kind="transactions" />}
      />
      {!isDatabaseConfigured() ? <DbMissing /> : <TransactionsClient items={items} />}
      {isDatabaseConfigured() ? (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Callback masuk terbaru</h2>
          <div className="rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Order ID</TableHead>
                  <TableHead>Platform</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Signature</TableHead>
                  <TableHead>Routing</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {callbacks.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{formatWib(item.received_at)}</TableCell>
                    <TableCell className="font-mono">{item.order_id ?? "—"}</TableCell>
                    <TableCell>{item.platform_code ?? "—"}</TableCell>
                    <TableCell>
                      <StatusBadge value={item.normalized_status} />
                    </TableCell>
                    <TableCell>{item.signature_valid ? "Valid" : "Invalid"}</TableCell>
                    <TableCell>
                      <StatusBadge value={item.is_duplicate ? "duplicate" : item.routing_status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
