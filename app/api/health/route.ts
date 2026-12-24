import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { pingDatabase } from "@/lib/db/queries/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { status: "error", db: "unconfigured", timestamp },
      { status: 503 },
    );
  }
  try {
    const ok = await pingDatabase();
    if (!ok) {
      return NextResponse.json(
        { status: "error", db: "unreachable", timestamp },
        { status: 503 },
      );
    }
    return NextResponse.json({ status: "ok", db: "connected", timestamp });
  } catch {
    return NextResponse.json(
      { status: "error", db: "unreachable", timestamp },
      { status: 503 },
    );
  }
}
