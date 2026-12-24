import { TransactionsClient } from "@/components/admin/transactions-client";
import { DbMissing } from "@/components/admin/app-shell";
import { ExportButtons } from "@/components/shared/export-buttons";
import { PageHeader } from "@/components/shared/page-header";
import { isDatabaseConfigured, loadTransactions } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const items = isDatabaseConfigured() ? await loadTransactions({}) : [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Transaksi"
        description="Cari order_id, filter platform/status, lalu buka inspector."
        actions={<ExportButtons kind="transactions" />}
      />
      {!isDatabaseConfigured() ? <DbMissing /> : <TransactionsClient items={items} />}
    </div>
  );
}
