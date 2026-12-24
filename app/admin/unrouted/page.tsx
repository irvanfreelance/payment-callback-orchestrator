import { UnroutedClient } from "@/components/shared/unrouted-client";
import { DbBanner, EmptyState } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getUnroutedPage } from "@/lib/services/admin-data";

export const dynamic = "force-dynamic";

export default async function UnroutedPage() {
  const loaded = await safeLoad(() => getUnroutedPage(null), { items: [], platforms: [] });
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Unrouted Orders</h1>
        <p className="text-sm text-muted-foreground">Tetapkan platform untuk order_id yang tidak cocok rule mana pun.</p>
      </div>
      <DbBanner error={loaded.error} />
      {loaded.data.items.length === 0 ? (
        <EmptyState title="Tidak ada unrouted" description="Semua callback valid sudah ter-route." />
      ) : (
        <UnroutedClient items={loaded.data.items} platforms={loaded.data.platforms} />
      )}
    </div>
  );
}
