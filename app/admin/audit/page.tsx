import { DbMissing } from "@/components/admin/app-shell";
import { ExportButtons } from "@/components/shared/export-buttons";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isDatabaseConfigured, loadAuditLogs } from "@/lib/services/admin";
import { formatWib } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const items = isDatabaseConfigured() ? await loadAuditLogs() : [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Logs"
        description="Riwayat replay, fallback, dan override routing (WIB)."
        actions={<ExportButtons kind="audit" />}
      />
      {!isDatabaseConfigured() ? <DbMissing /> : null}
      <div className="rounded-xl border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Waktu</TableHead>
              <TableHead>Aksi</TableHead>
              <TableHead>Aktor</TableHead>
              <TableHead>Order</TableHead>
              <TableHead>Alasan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>{formatWib(item.created_at)}</TableCell>
                <TableCell>{item.action}</TableCell>
                <TableCell>{item.actor_id}</TableCell>
                <TableCell className="font-mono">{item.order_id ?? "—"}</TableCell>
                <TableCell>{item.reason}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
