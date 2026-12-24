import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <Alert>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  );
}

export function DbBanner({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert>
      <AlertTitle>Database belum siap</AlertTitle>
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}
