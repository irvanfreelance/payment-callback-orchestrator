"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/copy-button";
import type { PlatformRow } from "@/lib/db/queries/platforms";

export function PlatformsClient({ platforms }: { platforms: PlatformRow[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  async function patch(id: string, body: Record<string, unknown>) {
    const response = await fetch(`/api/platforms/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) toast.error("Gagal memperbarui platform");
    else {
      toast.success("Platform diperbarui");
      router.refresh();
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {platforms.map((platform) => (
        <Card key={platform.id}>
          <CardHeader>
            <CardTitle>{platform.domain}</CardTitle>
            <CardDescription>
              {platform.name} · {platform.code}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="break-all font-mono text-xs">{platform.webhook_url}</p>
            <CopyButton value={platform.webhook_url} label="Salin webhook URL" />
            <div className="flex items-center justify-between">
              <span className="text-sm">notify_pending</span>
              <Switch
                checked={platform.notify_pending}
                onCheckedChange={(value) => patch(platform.id, { notify_pending: value })}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={pending === platform.id}
                onClick={async () => {
                  setPending(platform.id);
                  const response = await fetch(`/api/platforms/${platform.id}/test-ping`, { method: "POST" });
                  const data = await response.json().catch(() => ({}));
                  setPending(null);
                  if (!response.ok) {
                    toast.error(`Ping ${platform.code} gagal`);
                    return;
                  }
                  toast.message(`Ping ${platform.code}: HTTP ${data.http_status} (${data.duration_ms} ms)`);
                }}
              >
                Test Ping
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const response = await fetch(`/api/platforms/${platform.id}/rotate-secret`, { method: "POST" });
                  if (response.ok) toast.success("Secret lama disimpan untuk masa transisi");
                  else toast.error("Gagal rotasi secret");
                }}
              >
                Rotate Secret
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
