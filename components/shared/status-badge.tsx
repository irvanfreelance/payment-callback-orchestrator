import { Badge } from "@/components/ui/badge";

const MAP: Record<string, string> = {
  PAID: "bg-emerald-600 text-white",
  delivered: "bg-emerald-600 text-white",
  healthy: "bg-emerald-600 text-white",
  PENDING: "bg-amber-500 text-white",
  retrying: "bg-amber-500 text-white",
  pending: "bg-amber-500 text-white",
  degraded: "bg-amber-500 text-white",
  FAILED: "bg-red-600 text-white",
  EXPIRED: "bg-red-600 text-white",
  dead: "bg-red-600 text-white",
  down: "bg-red-600 text-white",
  unrouted: "bg-red-600 text-white",
};

export function StatusBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <Badge variant="outline">—</Badge>;
  return <Badge className={MAP[value] ?? ""} variant={MAP[value] ? "default" : "secondary"}>{value}</Badge>;
}
