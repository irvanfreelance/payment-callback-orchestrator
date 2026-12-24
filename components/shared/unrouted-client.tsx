"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmReasonDialog } from "@/components/shared/confirm-reason-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatWib } from "@/lib/time";

type Item = {
  id: string;
  order_id: string | null;
  vendor_code: string;
  normalized_status: string | null;
  gross_amount: string | null;
  received_at: string;
};

export function UnroutedClient({
  items,
  platforms,
}: {
  items: Item[];
  platforms: Array<{ code: string; name: string }>;
}) {
  const router = useRouter();
  const [active, setActive] = useState<Item | null>(null);
  const [platform, setPlatform] = useState(platforms[0]?.code ?? "TK");
  const [createRule, setCreateRule] = useState(true);

  return (
    <div className="grid gap-3">
      {items.map((item) => (
        <div key={item.id} className="rounded-xl border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono">{item.order_id}</div>
              <div className="text-sm text-muted-foreground">
                {item.vendor_code} · {formatWib(item.received_at)} · {item.gross_amount ?? "—"}
              </div>
            </div>
            <StatusBadge value={item.normalized_status} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <select
              className="h-9 rounded-lg border bg-background px-2 text-sm"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
            >
              {platforms.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <Switch checked={createRule} onCheckedChange={setCreateRule} />
              <Label>Buat prefix rule otomatis</Label>
            </div>
            <Button type="button" onClick={() => setActive(item)}>
              Assign & Kirim
            </Button>
          </div>
        </div>
      ))}

      <ConfirmReasonDialog
        open={Boolean(active)}
        title="Assign Platform & Dispatch"
        description={`Order ${active?.order_id ?? ""} akan dikirim ke ${platform}.`}
        confirmLabel="Assign & Kirim"
        onOpenChange={(open) => {
          if (!open) setActive(null);
        }}
        onConfirm={async (reason) => {
          if (!active) return;
          const prefix = active.order_id?.includes("-") ? `${active.order_id.split("-")[0]}-` : null;
          const res = await fetch(`/api/unrouted/${active.id}/resolve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              platform_code: platform,
              reason,
              create_prefix_rule: createRule,
              prefix,
            }),
          });
          if (!res.ok) {
            toast.error("Gagal assign unrouted");
            return;
          }
          toast.success("Order di-assign dan delivery dibuat");
          router.refresh();
        }}
      />
    </div>
  );
}
