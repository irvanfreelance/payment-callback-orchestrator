import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/api/http";
import { listPaymentVendors } from "@/lib/db/queries/payment-vendors";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = guardAdmin(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ items: await listPaymentVendors() });
}
