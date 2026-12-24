import { UnroutedClient } from "@/components/admin/unrouted-client";
import { DbMissing } from "@/components/admin/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { isDatabaseConfigured, loadUnrouted } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function UnroutedPage() {
  const items = isDatabaseConfigured() ? await loadUnrouted() : [];
  return (
    <div className="space-y-4">
      <PageHeader title="Unrouted" description="Assign platform untuk order_id yang tidak cocok rule mana pun." />
      {!isDatabaseConfigured() ? (
        <DbMissing />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tidak ada callback unrouted.</p>
      ) : (
        <UnroutedClient items={items} />
      )}
    </div>
  );
}
