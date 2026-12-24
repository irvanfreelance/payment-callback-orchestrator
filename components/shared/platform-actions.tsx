"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";

export function PlatformActions({
  id,
  notifyPending,
}: {
  id: string;
  notifyPending: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(notifyPending);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <Switch
          checked={pending}
          onCheckedChange={async (value) => {
            setPending(Boolean(value));
            const res = await fetch(`/api/platforms/${id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ notify_pending: Boolean(value) }),
            });
            if (!res.ok) toast.error("Gagal mengubah notify_pending");
            else {
              toast.success("Pengaturan disimpan");
              router.refresh();
            }
          }}
        />
        <Label>notify_pending</Label>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          const res = await fetch(`/api/platforms/${id}/test-ping`, { method: "POST" });
          const data = await res.json();
          if (!res.ok) toast.error("Test ping gagal");
          else toast.success(`Ping HTTP ${data.http_status ?? "timeout"} · ${data.duration_ms} ms`);
        }}
      >
        Test Ping
      </Button>
    </div>
  );
}
