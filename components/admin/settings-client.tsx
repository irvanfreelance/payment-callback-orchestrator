"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { AlertSettingRow } from "@/lib/db/queries/admin-settings";

export function SettingsClient({ alerts, email }: { alerts: AlertSettingRow[]; email: string }) {
  const router = useRouter();

  async function toggle(channel: string, is_enabled: boolean) {
    const response = await fetch("/api/settings/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, is_enabled }),
    });
    if (!response.ok) toast.error("Gagal menyimpan kanal alert");
    else {
      toast.success("Pengaturan alert disimpan");
      router.refresh();
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Akun Admin tunggal</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p>Email: {email}</p>
          <p>Role: Admin / Owner</p>
          <p>Sesi: cookie HttpOnly, SameSite=Lax</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Kanal alert DLQ & signature invalid</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {alerts.map((alert) => (
            <div key={alert.channel} className="flex items-center justify-between">
              <span className="capitalize">{alert.channel}</span>
              <Switch checked={alert.is_enabled} onCheckedChange={(value) => toggle(alert.channel, value)} />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
