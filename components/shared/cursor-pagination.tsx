import Link from "next/link";
import { Button } from "@/components/ui/button";

export function CursorPagination({ nextHref }: { nextHref: string | null }) {
  if (!nextHref) return null;
  return (
    <div className="flex justify-end">
      <Button variant="outline" render={<Link href={nextHref} />}>
        Berikutnya
      </Button>
    </div>
  );
}
