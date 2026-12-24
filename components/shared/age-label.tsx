"use client";

import { ageLabel } from "@/lib/time";

export function AgeLabel({ value }: { value: string }) {
  return <span suppressHydrationWarning>{ageLabel(value)}</span>;
}
