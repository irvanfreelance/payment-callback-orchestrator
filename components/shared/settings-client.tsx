"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type AlertRow = {
  channel: string;
  is_enabled: boolean;
  secret_ref: string | null;
  destination: string | null;
};

export function SettingsClient({
  email,
  alerts,
}: {
  email: string;
  alerts: AlertRow[];
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [rows, setRows] = useState(alerts);

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Akun Admin tunggal</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm">Email: {email}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-1">
              <Label>Password lama</Label>
              <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
            <div className="grid gap-1">
              <Label>Password baru</Label>
              <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} />
            </div>
          </div>
          <Button
            type="button"
            onClick={async () => {
              const res = await fetch("/api/settings", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password: { current, next } }),
              });
              if (!res.ok) toast.error("Gagal mengganti password");
              else toast.success("Password diperbarui");
            }}
          >
            Ganti password
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alerting</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {rows.map((row, idx) => (
            <div key={row.channel} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <div className="font-medium capitalize">{row.channel}</div>
                <div className="text-xs text-muted-foreground">{row.secret_ref ?? "secret_ref belum diisi"}</div>
              </div>
              <Switch
                checked={row.is_enabled}
                onCheckedChange={(value) => {
                  const nextRows = [...rows];
                  nextRows[idx] = { ...row, is_enabled: Boolean(value) };
                  setRows(nextRows);
                }}
              />
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              type="button"
              onClick={async () => {
                const res = await fetch("/api/settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    alerts: rows.map((row) => ({
                      channel: row.channel,
                      is_enabled: row.is_enabled,
                      secret_ref: row.secret_ref,
                      destination: row.destination,
                      triggers: { dlq: true, unrouted: true },
                    })),
                  }),
                });
                if (!res.ok) toast.error("Gagal menyimpan alert");
                else toast.success("Konfigurasi alert disimpan");
              }}
            >
              Simpan alert
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                const res = await fetch("/api/settings/alerts/test", { method: "POST" });
                if (!res.ok) toast.error("Uji alert gagal");
                else toast.success("Alert uji dicatat");
              }}
            >
              Kirim alert uji
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
