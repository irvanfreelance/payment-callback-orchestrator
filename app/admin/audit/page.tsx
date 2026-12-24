import { ExportButtons } from "@/components/shared/export-buttons";
import { DbBanner, EmptyState } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getAuditPage } from "@/lib/services/admin-data";
import { formatWib } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const loaded = await safeLoad(() => getAuditPage(), []);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Audit & Replay Logs</h1>
          <p className="text-sm text-muted-foreground">Riwayat aksi manual, waktu ditampilkan dalam WIB.</p>
        </div>
        <ExportButtons kind="audit" />
      </div>
      <DbBanner error={loaded.error} />
      {loaded.data.length === 0 ? (
        <EmptyState title="Belum ada audit" description="Aksi retry, fallback, dan override akan muncul di sini." />
      ) : (
        <div className="grid gap-2">
          {loaded.data.map((row) => (
            <div key={row.id} className="rounded-xl border p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="font-medium">{row.action}</div>
                <div className="text-muted-foreground">{formatWib(row.created_at)}</div>
              </div>
              <div className="text-muted-foreground">
                {row.actor_id} · {row.order_id ?? "—"} · {row.platform_code ?? "—"}
              </div>
              <p className="mt-1">{row.reason}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
