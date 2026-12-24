import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DashboardCharts } from "@/components/shared/charts/dashboard-charts";
import { StatusBadge } from "@/components/shared/status-badge";
import { DbBanner } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getDashboardPage } from "@/lib/services/admin-data";
import { formatWib } from "@/lib/time";

export const dynamic = "force-dynamic";

const empty = {
  kpis: {
    callbacks_today: 0,
    callbacks_valid: 0,
    callbacks_duplicate: 0,
    callbacks_invalid: 0,
    jobs_today: 0,
    jobs_delivered_today: 0,
    retrying: 0,
    dlq: 0,
    unrouted: 0,
  },
  breakdown: [],
  hourly: [],
  health: [],
  queue: { dlq: [], unrouted: [] },
  successRate: 0,
  from: "",
};

export default async function DashboardPage() {
  const loaded = await safeLoad(() => getDashboardPage(), empty);
  const { kpis, breakdown, hourly, health, queue, successRate } = loaded.data;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard Monitoring</h1>
        <p className="text-sm text-muted-foreground">Ringkasan kesehatan callback hari ini (WIB).</p>
      </div>
      <DbBanner error={loaded.error} />
      {(kpis.dlq > 0 || kpis.unrouted > 0) && (
        <Alert>
          <AlertTitle>Perlu tindakan</AlertTitle>
          <AlertDescription>
            DLQ {kpis.dlq} · Unrouted {kpis.unrouted}.{" "}
            <Link className="underline" href="/admin/retry-center">
              Buka Retry Center
            </Link>
            {" · "}
            <Link className="underline" href="/admin/unrouted">
              Buka Unrouted
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>Callback hari ini</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold">{kpis.callbacks_today}</div>
            <p className="text-xs text-muted-foreground">
              valid {kpis.callbacks_valid} · duplikat {kpis.callbacks_duplicate} · invalid {kpis.callbacks_invalid}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Delivery success rate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold">{successRate}%</div>
            <p className="text-xs text-muted-foreground">
              {kpis.jobs_delivered_today}/{kpis.jobs_today} job terkirim
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Antrean retry / DLQ</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold">
              {kpis.retrying} / {kpis.dlq}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Unrouted</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold">{kpis.unrouted}</div>
          </CardContent>
        </Card>
      </div>
      <DashboardCharts hourly={hourly} breakdown={breakdown} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Breakdown per platform</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {breakdown.map((row) => (
              <div key={row.code} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                <div>
                  <div className="font-medium">{row.name}</div>
                  <div className="text-muted-foreground">
                    callback {row.callbacks} · paid {row.paid} · delivered {row.delivered}
                  </div>
                </div>
                <div className="text-right text-xs">
                  retry {row.retrying} · DLQ {row.dlq}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Health endpoint platform</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {health.map((row) => {
              const status =
                row.last_succeeded == null ? "Belum dicek" : row.last_succeeded ? "Sehat" : "Down";
              return (
                <div key={row.platform_id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <div className="font-medium">{row.domain}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.last_checked_at ? formatWib(row.last_checked_at) : "—"} · HTTP {row.last_http_status ?? "—"}
                    </div>
                  </div>
                  <StatusBadge value={status} />
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Perlu tindakan</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          {queue.dlq.map((item) => (
            <div key={item.id} className="font-mono">
              DLQ {item.order_id} · {item.platform_code}
            </div>
          ))}
          {queue.unrouted.map((item) => (
            <div key={item.id} className="font-mono">
              Unrouted {item.order_id}
            </div>
          ))}
          {queue.dlq.length === 0 && queue.unrouted.length === 0 ? (
            <p className="text-muted-foreground">Tidak ada item tertunda.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
