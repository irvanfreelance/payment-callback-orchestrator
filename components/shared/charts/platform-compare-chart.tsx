"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

const config = {
  tk: { label: "teladankids.com", color: "var(--chart-1)" },
  blu: { label: "bisnislevelup.id", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function PlatformCompareChart({
  data,
}: {
  data: Array<{ hour: string; tk: number; blu: number }>;
}) {
  const chartData = data.length ? data : [{ hour: "00:00", tk: 0, blu: 0 }];
  return (
    <ChartContainer config={config} className="h-[260px] w-full">
      <BarChart data={chartData}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="hour" tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="tk" fill="var(--color-tk)" radius={4} />
        <Bar dataKey="blu" fill="var(--color-blu)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
