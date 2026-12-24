"use client";

import { Button } from "@/components/ui/button";
import { FileSpreadsheet, FileText } from "lucide-react";

export function ExportButtons({ kind }: { kind: "transactions" | "audit" | "dlq" }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" asChild>
        <a href={`/api/exports/pdf?kind=${kind}`}>
          <FileText />
          PDF
        </a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href={`/api/exports/xlsx?kind=${kind}`}>
          <FileSpreadsheet />
          XLSX
        </a>
      </Button>
    </div>
  );
}
