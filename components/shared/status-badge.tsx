import { Badge } from "@/components/ui/badge";

const SUCCESS = new Set(["PAID", "delivered", "Sehat", "processed", "routed"]);
const WARN = new Set(["PENDING", "retrying", "pending", "Terganggu", "unrouted", "processing"]);
const DANGER = new Set(["FAILED", "EXPIRED", "dead", "DLQ", "Down", "rejected", "conflict"]);

export function StatusBadge({ value }: { value: string | null | undefined }) {
  const label = value ?? "—";
  const variant = SUCCESS.has(label)
    ? "default"
    : DANGER.has(label)
      ? "destructive"
      : WARN.has(label)
        ? "secondary"
        : "outline";
  return <Badge variant={variant}>{label === "dead" ? "DLQ" : label}</Badge>;
}
