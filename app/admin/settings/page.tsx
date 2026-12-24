import { DbMissing } from "@/components/admin/app-shell";
import { SettingsClient } from "@/components/admin/settings-client";
import { PageHeader } from "@/components/shared/page-header";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAdminSession } from "@/lib/security/session";
import { isDatabaseConfigured, loadSettings } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getAdminSession();
  if (!isDatabaseConfigured()) {
    return (
      <div className="space-y-6">
        <PageHeader title="Settings" description="Akun admin, kanal alert, dan catatan SOP DLQ." />
        <DbMissing />
      </div>
    );
  }
  const { alerts, note } = await loadSettings();
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Akun admin, kanal alert, dan catatan SOP DLQ." />
      <SettingsClient alerts={alerts} email={session?.email ?? ""} />
      <Card>
        <CardHeader>
          <CardTitle>Catatan insiden / SOP DLQ</CardTitle>
        </CardHeader>
        <CardContent>
          <RichTextEditor initial={note?.content ?? null} />
        </CardContent>
      </Card>
    </div>
  );
}
