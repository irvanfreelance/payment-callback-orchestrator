"use client";

import { Button } from "@/components/ui/button";

export function ExportButtons({ kind }: { kind: "transactions" | "audit" | "dlq" }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" render={<a href={`/api/exports/pdf?kind=${kind}`} />}>
        Ekspor PDF
      </Button>
      <Button variant="outline" render={<a href={`/api/exports/xlsx?kind=${kind}`} />}>
        Ekspor XLSX
      </Button>
    </div>
  );
}
