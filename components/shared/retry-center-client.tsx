"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmReasonDialog } from "@/components/shared/confirm-reason-dialog";
import { PayloadInspectorButton } from "@/components/shared/payload-inspector-sheet";
import { formatWib } from "@/lib/time";

export type RetryJob = {
  id: string;
  order_id: string;
  platform_code: string;
  event_type: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  last_http_status: number | null;
  last_error: string | null;
  next_retry_at: string;
};

export function RetryCenterClient({ jobs }: { jobs: RetryJob[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<null | { type: "retry" | "bulk" | "fallback"; id?: string }>(null);

  const allSelected = jobs.length > 0 && selected.length === jobs.length;
  const selectedJobs = useMemo(() => jobs.filter((j) => selected.includes(j.id)), [jobs, selected]);

  async function post(url: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? "aksi_gagal");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={selected.length === 0}
          onClick={() => setDialog({ type: "bulk" })}
        >
          Bulk Retry ({selected.length})
        </Button>
      </div>

      <div className="hidden md:block overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(value) => setSelected(value ? jobs.map((j) => j.id) : [])}
                />
              </th>
              <th className="p-2 text-left">Order ID</th>
              <th className="p-2 text-left">Platform</th>
              <th className="p-2 text-left">Status</th>
              <th className="p-2 text-left">Attempt</th>
              <th className="p-2 text-left">HTTP</th>
              <th className="p-2 text-left">Retry berikutnya</th>
              <th className="p-2 text-left">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} className="border-t">
                <td className="p-2">
                  <Checkbox
                    checked={selected.includes(job.id)}
                    onCheckedChange={(value) =>
                      setSelected((prev) => (value ? [...prev, job.id] : prev.filter((id) => id !== job.id)))
                    }
                  />
                </td>
                <td className="p-2 font-mono">{job.order_id}</td>
                <td className="p-2">{job.platform_code}</td>
                <td className="p-2">
                  <StatusBadge value={job.status} />
                </td>
                <td className="p-2">
                  {job.attempt_count}/{job.max_attempts}
                </td>
                <td className="p-2">{job.last_http_status ?? "—"}</td>
                <td className="p-2">{formatWib(job.next_retry_at)}</td>
                <td className="p-2">
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" onClick={() => setDialog({ type: "retry", id: job.id })}>
                      Retry Now
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setDialog({ type: "fallback", id: job.id })}>
                      Fallback
                    </Button>
                    <PayloadInspectorButton label="Detail" endpoint={`/api/delivery-jobs/${job.id}`} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 md:hidden">
        {jobs.map((job) => (
          <div key={job.id} className="rounded-xl border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-sm">{job.order_id}</div>
                <div className="text-xs text-muted-foreground">{job.platform_code}</div>
              </div>
              <Checkbox
                checked={selected.includes(job.id)}
                onCheckedChange={(value) =>
                  setSelected((prev) => (value ? [...prev, job.id] : prev.filter((id) => id !== job.id)))
                }
              />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <StatusBadge value={job.status} />
              <span className="text-xs">
                {job.attempt_count}/{job.max_attempts}
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{job.last_error ?? "—"}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setDialog({ type: "retry", id: job.id })}>
                Retry Now
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDialog({ type: "fallback", id: job.id })}>
                Fallback
              </Button>
            </div>
          </div>
        ))}
      </div>

      <ConfirmReasonDialog
        open={Boolean(dialog)}
        title={
          dialog?.type === "fallback"
            ? "Manual Fallback"
            : dialog?.type === "bulk"
              ? "Bulk Retry"
              : "Retry Now"
        }
        description={
          dialog?.type === "bulk"
            ? `${selectedJobs.length} job akan di-requeue.`
            : "Tindakan ini akan mengubah status job dan dicatat di audit log."
        }
        confirmLabel="Konfirmasi"
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        onConfirm={async (reason) => {
          try {
            if (dialog?.type === "retry" && dialog.id) {
              await post(`/api/delivery-jobs/${dialog.id}/retry`, { reason });
              toast.success("Job di-requeue");
            } else if (dialog?.type === "fallback" && dialog.id) {
              await post(`/api/delivery-jobs/${dialog.id}/fallback`, { reason });
              toast.success("Job ditandai fallback");
            } else if (dialog?.type === "bulk") {
              await post("/api/delivery-jobs/bulk-retry", { reason, ids: selected });
              toast.success("Bulk retry selesai");
              setSelected([]);
            }
            router.refresh();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Aksi gagal");
          }
        }}
      />
    </div>
  );
}
