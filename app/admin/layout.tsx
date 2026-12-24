import { redirect } from "next/navigation";
import { AdminShell } from "@/components/shared/admin-shell";
import { getSessionFromCookies } from "@/lib/security/session";
import { safeLoad } from "@/lib/services/safe";
import { getNavCounts } from "@/lib/services/admin-data";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionFromCookies();
  if (!session) redirect("/login");
  const counts = await safeLoad(() => getNavCounts(), { dlq: 0, unrouted: 0 });
  return (
    <AdminShell counts={counts.data} email={session.email}>
      {children}
    </AdminShell>
  );
}
