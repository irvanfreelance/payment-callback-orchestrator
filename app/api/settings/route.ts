import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/http";
import {
  getAdminAccount,
  getAdminNote,
  listAlertSettings,
  upsertAdminNote,
  upsertAlertSetting,
  upsertAdminPassword,
} from "@/lib/db/queries/admin-settings";
import { hashPassword, verifyAdminPassword } from "@/lib/security/password";
import { secretStatus } from "@/lib/security/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return withAdmin(req, async ({ actorId }) => {
    const [account, alerts, sop, escalation] = await Promise.all([
      getAdminAccount().catch(() => null),
      listAlertSettings().catch(() => []),
      getAdminNote("dlq_sop").catch(() => null),
      getAdminNote("fallback_escalation").catch(() => null),
    ]);
    return NextResponse.json({
      account: {
        email: account?.email ?? actorId,
        totp_enabled: account?.totp_enabled ?? false,
        totp_configured: Boolean(process.env.ADMIN_TOTP_SECRET),
      },
      alerts: alerts.map((row) => ({ ...row, secret_status: secretStatus(row.secret_ref) })),
      notes: { sop, escalation },
    });
  });
}

const Patch = z.object({
  alerts: z
    .array(
      z.object({
        channel: z.enum(["telegram", "whatsapp", "email", "slack"]),
        is_enabled: z.boolean(),
        secret_ref: z.string().nullable(),
        destination: z.string().nullable(),
        triggers: z.record(z.string(), z.unknown()).default({}),
      }),
    )
    .optional(),
  note: z
    .object({
      note_key: z.enum(["dlq_sop", "fallback_escalation"]),
      title: z.string(),
      content: z.record(z.string(), z.unknown()),
    })
    .optional(),
  password: z
    .object({
      current: z.string().min(1),
      next: z.string().min(8).max(200),
    })
    .optional(),
});

export async function PATCH(req: NextRequest) {
  return withAdmin(
    req,
    async ({ actorId }) => {
      const parsed = Patch.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return jsonError("invalid_body", 400);
      if (parsed.data.alerts) {
        for (const alert of parsed.data.alerts) {
          await upsertAlertSetting(alert);
        }
      }
      if (parsed.data.note) {
        await upsertAdminNote({ ...parsed.data.note, updated_by: actorId });
      }
      if (parsed.data.password) {
        const account = await getAdminAccount().catch(() => null);
        const ok = await verifyAdminPassword(parsed.data.password.current, account?.password_hash ?? null);
        if (!ok) return jsonError("invalid_current_password", 400);
        await upsertAdminPassword(actorId, await hashPassword(parsed.data.password.next));
      }
      return NextResponse.json({ ok: true });
    },
    true,
  );
}
