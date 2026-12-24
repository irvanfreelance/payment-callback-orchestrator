"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function OrderIdTester() {
  const [orderId, setOrderId] = useState("TK-20261225-000999");
  const [result, setResult] = useState<string>("");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Live Order ID Routing Tester</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input value={orderId} onChange={(e) => setOrderId(e.target.value)} className="font-mono" />
          <Button
            type="button"
            onClick={async () => {
              const res = await fetch("/api/routing-rules/test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ order_id: orderId }),
              });
              const data = await res.json();
              if (!res.ok) {
                setResult("Gagal menguji routing");
                return;
              }
              setResult(
                data.matched
                  ? `Cocok: ${data.platform_code} via ${data.rule.match_type} ${data.rule.pattern}`
                  : "Unrouted",
              );
            }}
          >
            Uji
          </Button>
        </div>
        {result ? <p className="text-sm">{result}</p> : null}
      </CardContent>
    </Card>
  );
}
