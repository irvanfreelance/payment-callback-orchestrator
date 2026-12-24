import { ExportButtons } from "@/components/shared/export-buttons";
import { PayloadInspectorButton } from "@/components/shared/payload-inspector-sheet";
import { StatusBadge } from "@/components/shared/status-badge";
import { DbBanner } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getTransactionsPage } from "@/lib/services/admin-data";
import { formatWib } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const loaded = await safeLoad(() => getTransactionsPage(), { transactions: [], callbacks: [] });
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Transactions & Callbacks</h1>
          <p className="text-sm text-muted-foreground">Telusuri transaksi kanonik dan raw callback.</p>
        </div>
        <ExportButtons kind="transactions" />
      </div>
      <DbBanner error={loaded.error} />
      <section className="grid gap-3">
        <h2 className="font-medium">Transaksi</h2>
        <div className="grid gap-2">
          {loaded.data.transactions.map((tx) => (
            <div key={tx.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <div className="font-mono text-sm">{tx.order_id}</div>
                <div className="text-xs text-muted-foreground">
                  {tx.platform_code ?? "UNROUTED"} · {tx.vendor_code} · {formatWib(tx.created_at)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge value={tx.normalized_status} />
                <StatusBadge value={tx.delivery_status} />
                <PayloadInspectorButton label="Detail" endpoint={`/api/payment-transactions/${tx.id}`} />
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="grid gap-3">
        <h2 className="font-medium">Raw Callbacks</h2>
        <div className="grid gap-2">
          {loaded.data.callbacks.map((cb) => (
            <div key={cb.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <div className="font-mono text-sm">{cb.order_id ?? "—"}</div>
                <div className="text-xs text-muted-foreground">
                  {cb.vendor_code} · {cb.processing_status} · {formatWib(cb.received_at)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge value={cb.signature_valid ? "valid" : "invalid"} />
                <PayloadInspectorButton label="Detail" endpoint={`/api/inbound-callbacks/${cb.id}`} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
