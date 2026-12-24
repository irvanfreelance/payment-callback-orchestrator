"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export function OrderIdTester() {
  const [orderId, setOrderId] = useState("TK-20261225-000999");
  const [result, setResult] = useState<string>("Belum diuji");

  async function test() {
    const response = await fetch("/api/routing-rules/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: orderId }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      setResult("Gagal menguji routing");
      return;
    }
    if (!data.matched) {
      setResult("Unrouted");
      return;
    }
    setResult(`${data.matched.platform_domain} · ${data.matched.match_type} ${data.matched.pattern}`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={orderId} onChange={(e) => setOrderId(e.target.value)} className="font-mono" />
        <Button type="button" onClick={test}>
          Uji routing
        </Button>
      </div>
      <Badge variant="secondary">{result}</Badge>
    </div>
  );
}
