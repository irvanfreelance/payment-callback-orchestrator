import { SettingsClient } from "@/components/shared/settings-client";
import { RichTextEditor } from "@/components/shared/rich-text-editor";
import { DbBanner } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getSettingsPage } from "@/lib/services/admin-data";
import { getSessionFromCookies } from "@/lib/security/session";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getSessionFromCookies();
  const loaded = await safeLoad(() => getSettingsPage(), {
    account: null,
    alerts: [],
    sop: null,
    escalation: null,
  });

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings & Alerting</h1>
        <p className="text-sm text-muted-foreground">Akun admin tunggal, kanal alert, dan catatan SOP DLQ.</p>
      </div>
      <DbBanner error={loaded.error} />
      <SettingsClient
        email={loaded.data.account?.email ?? session?.email ?? process.env.ADMIN_EMAIL ?? ""}
        alerts={
          loaded.data.alerts.length
            ? loaded.data.alerts
            : [
                { channel: "telegram", is_enabled: false, secret_ref: "env://ALERT_TELEGRAM_BOT_TOKEN", destination: null },
                { channel: "email", is_enabled: false, secret_ref: "env://ALERT_EMAIL_API_KEY", destination: null },
                { channel: "whatsapp", is_enabled: false, secret_ref: "env://ALERT_WHATSAPP_TOKEN", destination: null },
              ]
        }
      />
      <RichTextEditor
        noteKey="dlq_sop"
        title="Catatan insiden / SOP DLQ"
        initial={loaded.data.sop?.content ?? null}
      />
      <RichTextEditor
        noteKey="fallback_escalation"
        title="Catatan eskalasi fallback"
        initial={loaded.data.escalation?.content ?? null}
      />
    </div>
  );
}
