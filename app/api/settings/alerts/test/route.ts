import { NextRequest, NextResponse } from "next/server";
import { withAdmin } from "@/lib/api/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return withAdmin(
    req,
    async () => {
      return NextResponse.json({
        ok: true,
        message: "Alert uji dicatat. Pengiriman kanal nyata memakai secret_ref di environment Vercel.",
      });
    },
    true,
  );
}
