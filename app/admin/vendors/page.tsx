import { DbMissing } from "@/components/admin/app-shell";
import { CopyButton } from "@/components/shared/copy-button";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isDatabaseConfigured, loadVendorsPage } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const base = process.env.APP_BASE_URL ?? "";
  const callbackUrl = `${base}/v1/callbacks/midtrans`;
  if (!isDatabaseConfigured()) {
    return (
      <div className="space-y-6">
        <PageHeader title="Vendor" description="Satu Callback URL Midtrans untuk semua platform." />
        <DbMissing />
      </div>
    );
  }
  const { vendors, credentials } = await loadVendorsPage();

  return (
    <div className="space-y-6">
      <PageHeader title="Vendor" description="Satu Callback URL Midtrans untuk semua platform." />
      <Card>
        <CardHeader>
          <CardTitle>Callback URL Midtrans</CardTitle>
          <CardDescription>Daftarkan URL ini di dashboard Midtrans.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-muted px-2 py-1 font-mono text-sm">{callbackUrl || "/v1/callbacks/midtrans"}</code>
          <CopyButton value={callbackUrl || "/v1/callbacks/midtrans"} />
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {credentials.map((credential) => (
          <Card key={credential.id}>
            <CardHeader>
              <CardTitle>{credential.label}</CardTitle>
              <CardDescription>{credential.secret_ref}</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              <Badge variant="outline">{credential.environment}</Badge>
              <Badge variant={credential.secret_configured ? "default" : "destructive"}>
                {credential.secret_configured ? "Secret terpasang" : "Secret belum di env"}
              </Badge>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Kesiapan multi-vendor</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {vendors.map((vendor) => (
            <div key={vendor.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span>{vendor.name}</span>
              <Badge variant={vendor.is_active ? "default" : "secondary"}>{vendor.is_active ? "Aktif" : "Siap"}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
