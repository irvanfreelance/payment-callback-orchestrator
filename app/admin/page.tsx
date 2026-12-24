import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { PlatformCompareChart } from "@/components/shared/charts/platform-compare-chart";
import { DbMissing } from "@/components/admin/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { isDatabaseConfigured, loadDashboard } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const data = isDatabaseConfigured() ? await loadDashboard() : null;
  if (!data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="Ringkasan callback dan delivery hari ini (WIB)." />
        <DbMissing />
      </div>
    );
  }
  const successRate =
    data.kpis.jobs_today === 0 ? 100 : Math.round((data.kpis.delivered_today / data.kpis.jobs_today) * 100);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Ringkasan callback dan delivery hari ini (WIB)." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>Callback Hari Ini</CardDescription>
            <CardTitle className="text-3xl">{data.kpis.callbacks_today}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Valid {data.kpis.valid_today} · Duplikat {data.kpis.duplicate_today} · Invalid {data.kpis.invalid_today}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Success Rate</CardDescription>
            <CardTitle className="text-3xl">{successRate}%</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.kpis.delivered_today}/{data.kpis.jobs_today} job terkirim
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Antrean DLQ/Retry</CardDescription>
            <CardTitle className="text-3xl">{data.kpis.dlq_count + data.kpis.retrying_count}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            DLQ {data.kpis.dlq_count} · Retrying {data.kpis.retrying_count}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Unrouted</CardDescription>
            <CardTitle className="text-3xl">{data.kpis.unrouted_count}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Perbandingan platform</CardTitle>
          <CardDescription>teladankids.com vs bisnislevelup.id</CardDescription>
        </CardHeader>
        <CardContent>
          <PlatformCompareChart data={data.hourly} />
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        {data.platforms.map((platform) => {
          const health = (platform.metadata?.health ?? {}) as { status?: string; http_status?: number };
          return (
            <Card key={platform.id}>
              <CardHeader>
                <CardTitle>{platform.domain}</CardTitle>
                <CardDescription>{platform.webhook_url}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center gap-2">
                <StatusBadge value={health.status ?? "healthy"} />
                <span className="text-sm text-muted-foreground">HTTP {health.http_status ?? "—"}</span>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {(data.kpis.dlq_count > 0 || data.kpis.unrouted_count > 0) && (
        <Alert>
          <AlertTitle>Perlu Tindakan Segera</AlertTitle>
          <AlertDescription className="flex flex-wrap gap-2 pt-2">
            {data.kpis.dlq_count > 0 ? (
              <Button asChild size="sm">
                <Link href="/admin/retry-center">Buka Retry & DLQ</Link>
              </Button>
            ) : null}
            {data.kpis.unrouted_count > 0 ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/unrouted">Buka Unrouted</Link>
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
