import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";

config({ path: ".env.local" });
config();
neonConfig.webSocketConstructor = ws;

function withOnConflict(sql: string): string {
  return sql.replace(/INSERT INTO\s+[a-z_]+[\s\S]*?;/gi, (full) => {
    if (/ON CONFLICT/i.test(full)) return full;
    return full.replace(/;\s*$/, " ON CONFLICT (id) DO NOTHING;");
  });
}

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DIRECT_URL atau DATABASE_URL wajib diisi untuk seed.");

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    const seedSql = readFileSync(resolve(process.cwd(), "drizzle/seed/data/erd-seed.sql"), "utf8");
    const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
    const seedScenarios = process.env.SEED_SCENARIOS === "true" || !isProd;

    const masterEnd = seedSql.indexOf("-- 5.5 Skenario 1");
    const masterSql = masterEnd > 0 ? seedSql.slice(0, masterEnd) + "\nCOMMIT;" : seedSql;
    const scenarioSql = masterEnd > 0 ? "BEGIN;\n" + seedSql.slice(masterEnd) : "";

    console.log("seed master");
    await client.query(withOnConflict(masterSql.replace(/^BEGIN;/m, "BEGIN;")));

    if (seedScenarios && scenarioSql) {
      console.log("seed skenario transaksi");
      await client.query(withOnConflict(scenarioSql));
    } else {
      console.log("lewati seed skenario (production)");
    }

    await client.query(`
      INSERT INTO alert_settings (channel, is_enabled, secret_ref, destination, triggers)
      VALUES
        ('telegram', FALSE, 'env://ALERT_TELEGRAM_BOT_TOKEN', NULL, '{"dlq":true,"unrouted":true}'::jsonb),
        ('email', FALSE, 'env://ALERT_EMAIL_API_KEY', NULL, '{"dlq":true}'::jsonb),
        ('whatsapp', FALSE, 'env://ALERT_WHATSAPP_TOKEN', NULL, '{"dlq":true}'::jsonb)
      ON CONFLICT (channel) DO NOTHING
    `);

    await client.query(`
      INSERT INTO admin_notes (note_key, title, content, updated_by)
      VALUES
        ('dlq_sop', 'SOP Penanganan DLQ', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Periksa last_error, pulihkan endpoint platform, lalu Retry Now dengan alasan."}]}]}'::jsonb, 'system'),
        ('fallback_escalation', 'Catatan Eskalasi Fallback', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Gunakan Manual Fallback hanya jika platform sudah diaktifkan lewat jalur lain."}]}]}'::jsonb, 'system')
      ON CONFLICT (note_key) DO NOTHING
    `);

    console.log("seed selesai");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
