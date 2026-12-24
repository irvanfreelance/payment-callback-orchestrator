import { RetryCenterClient } from "@/components/shared/retry-center-client";
import { ExportButtons } from "@/components/shared/export-buttons";
import { DbBanner, EmptyState } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getRetryCenterPage } from "@/lib/services/admin-data";

export const dynamic = "force-dynamic";

export default async function RetryCenterPage() {
  const loaded = await safeLoad(() => getRetryCenterPage(null), []);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Failed & DLQ Queue</h1>
          <p className="text-sm text-muted-foreground">Retry manual, bulk retry, dan fallback dengan alasan wajib.</p>
        </div>
        <ExportButtons kind="dlq" />
      </div>
      <DbBanner error={loaded.error} />
      {loaded.data.length === 0 ? (
        <EmptyState title="Antrean kosong" description="Tidak ada job retrying, DLQ, atau pending tertunda." />
      ) : (
        <RetryCenterClient jobs={loaded.data} />
      )}
    </div>
  );
}
