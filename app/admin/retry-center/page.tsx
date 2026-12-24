import { RetryCenterClient } from "@/components/admin/retry-center-client";
import { DbMissing } from "@/components/admin/app-shell";
import { ExportButtons } from "@/components/shared/export-buttons";
import { PageHeader } from "@/components/shared/page-header";
import { isDatabaseConfigured, loadRetryCenter } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function RetryCenterPage() {
  const jobs = isDatabaseConfigured() ? await loadRetryCenter() : [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Retry & DLQ"
        description="Retry manual, bulk retry, dan fallback dengan alasan wajib."
        actions={<ExportButtons kind="dlq" />}
      />
      {!isDatabaseConfigured() ? (
        <DbMissing />
      ) : jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tidak ada job retry atau DLQ.</p>
      ) : (
        <RetryCenterClient jobs={jobs} />
      )}
    </div>
  );
}
