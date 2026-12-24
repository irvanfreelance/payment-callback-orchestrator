"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmReasonDialog } from "@/components/shared/confirm-reason-dialog";
import { formatWib } from "@/lib/time";
import type { DeliveryJobRow } from "@/lib/db/queries/delivery-jobs";
import type { DeliveryAttemptRow } from "@/lib/db/queries/delivery-attempts";

export function RetryCenterClient({ jobs }: { jobs: DeliveryJobRow[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<null | { type: "retry" | "fallback" | "bulk"; id?: string }>(null);
  const [detail, setDetail] = useState<{ job: DeliveryJobRow; attempts: DeliveryAttemptRow[] } | null>(null);

  const allSelected = jobs.length > 0 && selected.length === jobs.length;
  const selectedJobs = useMemo(() => jobs.filter((job) => selected.includes(job.id)), [jobs, selected]);

  async function openDetail(id: string) {
    const response = await fetch(`/api/delivery-jobs/${id}`);
    if (!response.ok) {
      toast.error("Gagal memuat detail job");
      return;
    }
    setDetail(await response.json());
  }

  async function runAction(reason: string) {
    if (!dialog) return;
    if (dialog.type === "bulk") {
      const response = await fetch("/api/delivery-jobs/bulk-retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected, reason }),
      });
      if (!response.ok) {
        toast.error("Bulk retry gagal");
        throw new Error("bulk_failed");
      }
      toast.success("Bulk retry dijadwalkan");
      setSelected([]);
    } else if (dialog.id) {
      const path = dialog.type === "retry" ? "retry" : "fallback";
      const response = await fetch(`/api/delivery-jobs/${dialog.id}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!response.ok) {
        toast.error(dialog.type === "retry" ? "Retry gagal" : "Fallback gagal");
        throw new Error("action_failed");
      }
      toast.success(dialog.type === "retry" ? "Retry dijadwalkan" : "Fallback dicatat");
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button disabled={selected.length === 0} onClick={() => setDialog({ type: "bulk" })}>
          Bulk Retry ({selected.length})
        </Button>
      </div>
      <div className="hidden md:block rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(value) => setSelected(value ? jobs.map((job) => job.id) : [])}
                  aria-label="Pilih semua"
                />
              </TableHead>
              <TableHead>Order ID</TableHead>
              <TableHead>Platform</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Attempt</TableHead>
              <TableHead>HTTP</TableHead>
              <TableHead>Error</TableHead>
              <TableHead>Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {jobs.map((job) => (
              <TableRow key={job.id} className="cursor-pointer" onClick={() => openDetail(job.id)}>
                <TableCell onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    checked={selected.includes(job.id)}
                    onCheckedChange={(value) =>
                      setSelected((current) => (value ? [...current, job.id] : current.filter((id) => id !== job.id)))
                    }
                  />
                </TableCell>
                <TableCell className="font-mono">{job.order_id}</TableCell>
                <TableCell>{job.platform_code}</TableCell>
                <TableCell>
                  <StatusBadge value={job.status} />
                </TableCell>
                <TableCell>
                  {job.attempt_count}/{job.max_attempts}
                </TableCell>
                <TableCell>{job.last_http_status ?? "—"}</TableCell>
                <TableCell className="max-w-48 truncate">{job.last_error ?? "—"}</TableCell>
                <TableCell onClick={(event) => event.stopPropagation()} className="space-x-2">
                  <Button size="sm" onClick={() => setDialog({ type: "retry", id: job.id })}>
                    Retry Now
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDialog({ type: "fallback", id: job.id })}>
                    Manual Fallback
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="grid gap-3 md:hidden">
        {jobs.map((job) => (
          <div key={job.id} className="rounded-xl border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Checkbox
                checked={selected.includes(job.id)}
                onCheckedChange={(value) =>
                  setSelected((current) => (value ? [...current, job.id] : current.filter((id) => id !== job.id)))
                }
              />
              <StatusBadge value={job.status} />
            </div>
            <button type="button" className="font-mono text-sm" onClick={() => openDetail(job.id)}>
              {job.order_id}
            </button>
            <p className="text-xs text-muted-foreground">{job.last_error ?? "Tidak ada error"}</p>
            <div className="flex gap-2">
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
        title={dialog?.type === "fallback" ? "Manual Fallback" : dialog?.type === "bulk" ? "Bulk Retry" : "Retry Now"}
        description={
          dialog?.type === "bulk"
            ? `${selectedJobs.length} job akan diantrikan ulang.`
            : "Tindakan ini dicatat di audit log."
        }
        confirmLabel="Konfirmasi"
        onOpenChange={(open) => !open && setDialog(null)}
        onConfirm={runAction}
      />
      <Sheet open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Timeline pengiriman</SheetTitle>
            <SheetDescription className="font-mono">{detail?.job.order_id}</SheetDescription>
          </SheetHeader>
          <div className="space-y-3 px-4 pb-6">
            {detail?.attempts.map((attempt) => (
              <div key={attempt.id} className="rounded-lg border p-3 text-sm">
                <div className="flex justify-between">
                  <span>Attempt {attempt.attempt_no}</span>
                  <StatusBadge value={attempt.succeeded ? "delivered" : "dead"} />
                </div>
                <p className="text-muted-foreground">{formatWib(attempt.created_at)}</p>
                <p>HTTP {attempt.response_status ?? "timeout"} · {attempt.duration_ms ?? 0} ms</p>
                <p className="text-xs">{attempt.error_message ?? attempt.response_body}</p>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
