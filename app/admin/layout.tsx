import { redirect } from "next/navigation";
import { AppShell } from "@/components/admin/app-shell";
import { getAdminSession } from "@/lib/security/session";
import { loadNavCounts } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();
  if (!session) redirect("/login");
  const counts = await loadNavCounts();
  return (
    <AppShell counts={{ retrying: counts.retrying, unrouted: counts.unrouted, dlq: counts.dlq }}>
      {children}
    </AppShell>
  );
}
