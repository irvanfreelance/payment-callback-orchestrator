"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { StatusBadge } from "@/components/shared/status-badge";
import { CopyButton } from "@/components/shared/copy-button";
import { formatIdr, formatWib } from "@/lib/time";
import type { PaymentTransactionRow } from "@/lib/db/queries/payment-transactions";

export function TransactionsClient({ items }: { items: PaymentTransactionRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    tx: PaymentTransactionRow;
    callback: { raw_payload: unknown; signature_valid: boolean } | null;
    attempts: Array<{ id: string; attempt_no: number; response_status: number | null; created_at: string; succeeded: boolean }>;
  } | null>(null);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (query && !item.order_id.toLowerCase().includes(query.toLowerCase())) return false;
      if (platform && item.platform_code !== platform) return false;
      if (status && item.normalized_status !== status) return false;
      return true;
    });
  }, [items, query, platform, status]);

  async function openDetail(id: string) {
    const response = await fetch(`/api/payment-transactions/${id}`);
    if (response.ok) setDetail(await response.json());
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row">
        <Input
          placeholder="Cari order_id"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="font-mono md:max-w-sm"
        />
        <div className="flex flex-wrap gap-2">
          {["TK", "BLU"].map((code) => (
            <Button key={code} size="sm" variant={platform === code ? "default" : "outline"} onClick={() => setPlatform(platform === code ? null : code)}>
              {code}
            </Button>
          ))}
          {["PAID", "PENDING", "EXPIRED", "FAILED"].map((value) => (
            <Button key={value} size="sm" variant={status === value ? "default" : "outline"} onClick={() => setStatus(status === value ? null : value)}>
              {value}
            </Button>
          ))}
        </div>
      </div>
      <div className="rounded-xl border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order ID</TableHead>
              <TableHead>Platform</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Nominal</TableHead>
              <TableHead>Delivery</TableHead>
              <TableHead>Dibuat</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((item) => (
              <TableRow key={item.id} className="cursor-pointer" onClick={() => openDetail(item.id)}>
                <TableCell className="font-mono">{item.order_id}</TableCell>
                <TableCell>{item.platform_code ?? "—"}</TableCell>
                <TableCell>
                  <StatusBadge value={item.normalized_status} />
                </TableCell>
                <TableCell>{formatIdr(item.gross_amount)}</TableCell>
                <TableCell>
                  <StatusBadge value={item.delivery_status} />
                </TableCell>
                <TableCell>{formatWib(item.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex justify-end">
        <Button variant="outline" onClick={() => router.refresh()}>
          Muat ulang
        </Button>
      </div>
      <Sheet open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Detail transaksi</SheetTitle>
            <SheetDescription className="font-mono">{detail?.tx.order_id}</SheetDescription>
          </SheetHeader>
          {detail ? (
            <div className="px-4 pb-6">
              <Tabs defaultValue="summary">
                <TabsList>
                  <TabsTrigger value="summary">Ringkasan</TabsTrigger>
                  <TabsTrigger value="raw">Raw JSON Midtrans</TabsTrigger>
                  <TabsTrigger value="timeline">Delivery Timeline</TabsTrigger>
                </TabsList>
                <TabsContent value="summary" className="space-y-2 pt-3 text-sm">
                  <p>Status: {detail.tx.normalized_status}</p>
                  <p>Vendor: {detail.tx.vendor_status}</p>
                  <p>Nominal: {formatIdr(detail.tx.gross_amount)}</p>
                  <p>Metode: {detail.tx.payment_method ?? "—"}</p>
                  <CopyButton value={detail.tx.order_id} label="Salin order_id" />
                </TabsContent>
                <TabsContent value="raw" className="space-y-2 pt-3">
                  <CopyButton value={JSON.stringify(detail.callback?.raw_payload ?? {}, null, 2)} label="Salin JSON" />
                  <ScrollArea className="h-72 rounded-lg border p-3">
                    <pre className="text-xs font-mono whitespace-pre-wrap">
                      {JSON.stringify(detail.callback?.raw_payload ?? {}, null, 2)}
                    </pre>
                  </ScrollArea>
                </TabsContent>
                <TabsContent value="timeline" className="space-y-2 pt-3">
                  {detail.attempts.map((attempt) => (
                    <div key={attempt.id} className="rounded-lg border p-3 text-sm">
                      Attempt {attempt.attempt_no} · HTTP {attempt.response_status ?? "—"} · {formatWib(attempt.created_at)}
                    </div>
                  ))}
                </TabsContent>
              </Tabs>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
