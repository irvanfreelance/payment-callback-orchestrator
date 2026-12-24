import { headers } from "next/headers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/shared/copy-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { DbBanner } from "@/components/shared/empty-state";
import { safeLoad } from "@/lib/services/safe";
import { getVendorsPage } from "@/lib/services/admin-data";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "localhost:3000";
  const proto = hdrs.get("x-forwarded-proto") ?? "https";
  const baseUrl = process.env.APP_BASE_URL || `${proto}://${host}`;
  const loaded = await safeLoad(() => getVendorsPage(baseUrl), { vendors: [], credentials: [] });

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Payment Vendors & Credentials</h1>
        <p className="text-sm text-muted-foreground">Callback URL tunggal per vendor. Server Key tidak pernah ditampilkan.</p>
      </div>
      <DbBanner error={loaded.error} />
      <div className="grid gap-4">
        {loaded.data.vendors.map((vendor) => (
          <Card key={vendor.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {vendor.name}
                <StatusBadge value={vendor.is_active ? "aktif" : "nonaktif"} />
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <div className="font-mono break-all">{vendor.callback_url}</div>
              <CopyButton value={vendor.callback_url} label="Salin Callback URL" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-3">
        {loaded.data.credentials.map((cred) => (
          <div key={cred.id} className="rounded-xl border p-4 text-sm">
            <div className="font-medium">{cred.label}</div>
            <div className="text-muted-foreground">
              {cred.vendor_code} · {cred.environment} · {cred.secret_ref}
            </div>
            <div className="mt-2">
              Env {cred.secret_status.env_name}: {cred.secret_status.configured ? "terkonfigurasi" : "belum diisi"}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
