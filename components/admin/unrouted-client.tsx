"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select as PlatformPicker,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ConfirmReasonDialog } from "@/components/shared/confirm-reason-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatIdr, formatWib } from "@/lib/time";
import { AgeLabel } from "@/components/shared/age-label";
import type { InboundCallbackRow } from "@/lib/db/queries/inbound-callbacks";

export function UnroutedClient({ items }: { items: InboundCallbackRow[] }) {
  const router = useRouter();
  const [platform, setPlatform] = useState<Record<string, string>>({});
  const [prefix, setPrefix] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState<string | null>(null);

  return (
    <div className="grid gap-3">
      {items.map((item) => (
        <div key={item.id} className="rounded-xl border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono font-medium">{item.order_id}</p>
            <StatusBadge value={item.normalized_status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {item.vendor_code} · {formatIdr(item.gross_amount)} · {formatWib(item.received_at)} · <AgeLabel value={item.received_at} />
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <PlatformPicker value={platform[item.id] ?? ""} onValueChange={(value) => setPlatform((c) => ({ ...c, [item.id]: value }))}>
              <SelectTrigger>
                <SelectValue placeholder="Pilih platform" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TK">teladankids.com</SelectItem>
                <SelectItem value="BLU">bisnislevelup.id</SelectItem>
              </SelectContent>
            </PlatformPicker>
            <div className="flex items-center gap-2">
              <Switch
                checked={Boolean(prefix[item.id])}
                onCheckedChange={(value) => setPrefix((c) => ({ ...c, [item.id]: value }))}
                id={`prefix-${item.id}`}
              />
              <Label htmlFor={`prefix-${item.id}`}>Buat prefix rule otomatis</Label>
            </div>
          </div>
          <Button disabled={!platform[item.id]} onClick={() => setActive(item.id)}>
            Assign & Kirim
          </Button>
        </div>
      ))}
      <ConfirmReasonDialog
        open={Boolean(active)}
        title="Assign & Kirim"
        description="Callback unrouted akan diarahkan ke platform yang dipilih."
        confirmLabel="Assign & Kirim"
        onOpenChange={(open) => !open && setActive(null)}
        onConfirm={async (reason) => {
          if (!active) return;
          const response = await fetch(`/api/unrouted/${active}/resolve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              platform_code: platform[active],
              reason,
              create_prefix_rule: Boolean(prefix[active]),
            }),
          });
          if (!response.ok) {
            toast.error("Gagal assign unrouted");
            throw new Error("assign_failed");
          }
          toast.success("Unrouted berhasil di-assign");
          router.refresh();
        }}
      />
    </div>
  );
}
