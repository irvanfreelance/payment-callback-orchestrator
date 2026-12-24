"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const config = {
  TK: { label: "Teladan Kids", color: "var(--chart-1)" },
  BLU: { label: "Bisnis Level Up", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function DashboardCharts({
  hourly,
  breakdown,
}: {
  hourly: Array<{ hour: string; platform_code: string; callbacks: number }>;
  breakdown: Array<{ code: string; name: string; callbacks: number; paid: number }>;
}) {
  const hours = Array.from(new Set(hourly.map((h) => h.hour)));
  const hourlyData = hours.map((hour) => ({
    hour,
    TK: hourly.find((h) => h.hour === hour && h.platform_code === "TK")?.callbacks ?? 0,
    BLU: hourly.find((h) => h.hour === hour && h.platform_code === "BLU")?.callbacks ?? 0,
  }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Callback per jam (WIB)</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartContainer config={config} className="h-64 w-full">
            <BarChart data={hourlyData}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="hour" />
              <YAxis allowDecimals={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="TK" fill="var(--color-TK)" radius={4} />
              <Bar dataKey="BLU" fill="var(--color-BLU)" radius={4} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Perbandingan platform hari ini</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartContainer config={config} className="h-64 w-full">
            <BarChart data={breakdown.map((b) => ({ name: b.code, callback: b.callbacks, paid: b.paid }))}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" />
              <YAxis allowDecimals={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="callback" fill="var(--chart-3)" radius={4} />
              <Bar dataKey="paid" fill="var(--chart-4)" radius={4} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
    </div>
  );
}
