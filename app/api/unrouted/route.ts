import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listUnroutedCallbacks } from "@/lib/db/queries/inbound-callbacks";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ items: await listUnroutedCallbacks() });
}
