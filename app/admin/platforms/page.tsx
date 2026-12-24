import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SortableRules } from "@/components/shared/sortable-rules";
import { OrderIdTester } from "@/components/shared/order-id-tester";
import { PlatformActions } from "@/components/shared/platform-actions";
import { DbBanner } from "@/components/shared/empty-state";
import { CopyButton } from "@/components/shared/copy-button";
import { safeLoad } from "@/lib/services/safe";
import { getPlatformsPage } from "@/lib/services/admin-data";

export const dynamic = "force-dynamic";

export default async function PlatformsPage() {
  const loaded = await safeLoad(() => getPlatformsPage(), { platforms: [], rules: [], health: [] });
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Platforms & Routing Rules</h1>
        <p className="text-sm text-muted-foreground">Kelola webhook platform dan prioritas routing order_id.</p>
      </div>
      <DbBanner error={loaded.error} />
      <div className="grid gap-4 lg:grid-cols-2">
        {loaded.data.platforms.map((platform) => (
          <Card key={platform.id}>
            <CardHeader>
              <CardTitle>
                {platform.name} ({platform.code})
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="font-mono break-all">{platform.webhook_url}</div>
              <CopyButton value={platform.webhook_url} label="Salin webhook URL" />
              <div>Secret ref: {platform.webhook_secret_ref}</div>
              <PlatformActions id={platform.id} notifyPending={platform.notify_pending} />
            </CardContent>
          </Card>
        ))}
      </div>
      <OrderIdTester />
      <Card>
        <CardHeader>
          <CardTitle>Prioritas routing rules</CardTitle>
        </CardHeader>
        <CardContent>
          <SortableRules rules={loaded.data.rules} />
        </CardContent>
      </Card>
    </div>
  );
}
