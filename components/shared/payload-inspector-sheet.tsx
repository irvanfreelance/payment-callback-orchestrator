"use client";

import { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CopyButton } from "@/components/shared/copy-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatWib } from "@/lib/time";

type Detail = {
  item: Record<string, unknown>;
  jobs?: Array<Record<string, unknown>>;
  attempts?: Array<Record<string, unknown>>;
  callbacks?: Array<Record<string, unknown>>;
};

export function PayloadInspectorButton({
  label,
  endpoint,
}: {
  label: string;
  endpoint: string;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          const res = await fetch(endpoint);
          const data = (await res.json()) as Detail;
          setDetail(data);
          setOpen(true);
        }}
      >
        {label}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Inspector</SheetTitle>
          </SheetHeader>
          {detail ? (
            <Tabs defaultValue="ringkasan" className="px-4 pb-4">
              <TabsList>
                <TabsTrigger value="ringkasan">Ringkasan</TabsTrigger>
                <TabsTrigger value="raw">Raw JSON</TabsTrigger>
                <TabsTrigger value="timeline">Delivery Timeline</TabsTrigger>
              </TabsList>
              <TabsContent value="ringkasan" className="grid gap-2 pt-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono">{String(detail.item.order_id ?? "")}</span>
                  <CopyButton value={String(detail.item.order_id ?? "")} />
                </div>
                <StatusBadge value={String(detail.item.normalized_status ?? detail.item.status ?? "")} />
                <p>Platform: {String(detail.item.platform_code ?? "—")}</p>
                <p>Nominal: {String(detail.item.gross_amount ?? detail.item.amount ?? "—")}</p>
                <p>Signature valid: {String(detail.item.signature_valid ?? "—")}</p>
              </TabsContent>
              <TabsContent value="raw">
                <div className="mb-2">
                  <CopyButton value={JSON.stringify(detail.item.raw_payload ?? detail.item.payload ?? detail.item, null, 2)} label="Salin JSON" />
                </div>
                <ScrollArea className="h-80 rounded-lg border p-3">
                  <pre className="font-mono text-xs whitespace-pre-wrap">
                    {JSON.stringify(detail.item.raw_payload ?? detail.item.payload ?? detail.item, null, 2)}
                  </pre>
                </ScrollArea>
              </TabsContent>
              <TabsContent value="timeline" className="grid gap-2 pt-3">
                {(detail.attempts ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">Belum ada attempt.</p>
                ) : (
                  (detail.attempts ?? []).map((attempt) => (
                    <div key={String(attempt.id)} className="rounded-lg border p-2 text-sm">
                      <div>
                        Attempt {String(attempt.attempt_no)} · {formatWib(String(attempt.created_at))}
                      </div>
                      <div>
                        HTTP {String(attempt.response_status ?? "—")} · {String(attempt.duration_ms ?? "—")} ms
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>
            </Tabs>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
