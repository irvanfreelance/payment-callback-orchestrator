import { PlatformsClient } from "@/components/admin/platforms-client";
import { DbMissing } from "@/components/admin/app-shell";
import { OrderIdTester } from "@/components/shared/order-id-tester";
import { PageHeader } from "@/components/shared/page-header";
import { SortableRules } from "@/components/shared/sortable-rules";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isDatabaseConfigured, loadPlatformsPage } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function PlatformsPage() {
  if (!isDatabaseConfigured()) {
    return (
      <div className="space-y-6">
        <PageHeader title="Platform & Routing" description="Kelola webhook platform, prioritas rule, dan uji order_id." />
        <DbMissing />
      </div>
    );
  }
  const { platforms, rules } = await loadPlatformsPage();
  return (
    <div className="space-y-6">
      <PageHeader title="Platform & Routing" description="Kelola webhook platform, prioritas rule, dan uji order_id." />
      <PlatformsClient platforms={platforms} />
      <Card>
        <CardHeader>
          <CardTitle>Prioritas routing rules</CardTitle>
          <CardDescription>Geser baris untuk mengubah priority. Evaluasi tetap exact → prefix → regex.</CardDescription>
        </CardHeader>
        <CardContent>
          <SortableRules initial={rules} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Live Order ID Routing Tester</CardTitle>
        </CardHeader>
        <CardContent>
          <OrderIdTester />
        </CardContent>
      </Card>
    </div>
  );
}
