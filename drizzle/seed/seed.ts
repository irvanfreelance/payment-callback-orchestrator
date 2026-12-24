import { readFile } from "node:fs/promises";
import path from "node:path";
import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";
import { loadLocalEnv } from "../../lib/load-env";

neonConfig.webSocketConstructor = ws;
loadLocalEnv();

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_SCENARIO_SEED !== "true") {
    console.log("Seed skenario dilewati di production.");
  }
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DIRECT_URL atau DATABASE_URL wajib diisi untuk seed");
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      INSERT INTO payment_vendors (id, code, name, adapter_key, is_active, config) VALUES
      ('11111111-1111-4111-8111-000000000001', 'midtrans', 'Midtrans', 'midtrans', TRUE,
       '{"signature":"sha512"}'::jsonb),
      ('11111111-1111-4111-8111-000000000002', 'xendit', 'Xendit', 'xendit', FALSE,
       '{"signature":"callback_token"}'::jsonb),
      ('11111111-1111-4111-8111-000000000003', 'duitku', 'Duitku', 'duitku', FALSE,
       '{"ready":true}'::jsonb),
      ('11111111-1111-4111-8111-000000000004', 'tripay', 'Tripay', 'tripay', FALSE,
       '{"ready":true}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name,
        adapter_key = EXCLUDED.adapter_key,
        is_active = EXCLUDED.is_active,
        config = EXCLUDED.config
    `);
    await client.query(`
      INSERT INTO platforms (id, code, name, domain, webhook_url, webhook_secret_ref, delivery_timeout_ms, max_delivery_attempts, notify_pending, metadata) VALUES
      ('33333333-3333-4333-8333-000000000001', 'TK',  'Teladan Kids',     'teladankids.com',
       'https://teladankids.com/api/webhooks/payment-orchestrator',
       'env://PLATFORM_TK_WEBHOOK_SECRET', 10000, 10, FALSE,
       '{"business":"kelas online anak"}'::jsonb),
      ('33333333-3333-4333-8333-000000000002', 'BLU', 'Bisnis Level Up', 'bisnislevelup.id',
       'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
       'env://PLATFORM_BLU_WEBHOOK_SECRET', 10000, 10, TRUE,
       '{"business":"kelas & membership bisnis"}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name,
        domain = EXCLUDED.domain,
        webhook_url = EXCLUDED.webhook_url,
        webhook_secret_ref = EXCLUDED.webhook_secret_ref,
        notify_pending = EXCLUDED.notify_pending
    `);
    await client.query(`
      INSERT INTO vendor_credentials (
        id, vendor_id, platform_id, environment, label, merchant_identifier,
        secret_ref, secret_fingerprint, is_active, is_default, metadata
      ) VALUES
      ('22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001', NULL, 'production',
       'Midtrans Production - Shared TK & BLU', 'G123456789',
       'env://MIDTRANS_PROD_SERVER_KEY', 'sha256:7b1e9c0a4d2f', TRUE, TRUE, '{}'::jsonb),
      ('22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000001', NULL, 'sandbox',
       'Midtrans Sandbox - Shared TK & BLU', 'G987654321',
       'env://MIDTRANS_SANDBOX_SERVER_KEY', 'sha256:1c4d8e2b9a07', TRUE, TRUE, '{}'::jsonb)
      ON CONFLICT (vendor_id, label) DO UPDATE SET
        secret_ref = EXCLUDED.secret_ref,
        merchant_identifier = EXCLUDED.merchant_identifier,
        is_active = EXCLUDED.is_active,
        is_default = EXCLUDED.is_default
    `);
    await client.query(`
      INSERT INTO routing_rules (id, platform_id, vendor_id, match_type, pattern, priority, is_active, description) VALUES
      ('44444444-4444-4444-8444-000000000001', '33333333-3333-4333-8333-000000000001', NULL, 'prefix', 'TK-',  100, TRUE, 'Prefix standar Teladan Kids'),
      ('44444444-4444-4444-8444-000000000002', '33333333-3333-4333-8333-000000000002', NULL, 'prefix', 'BLU-', 100, TRUE, 'Prefix standar Bisnis Level Up'),
      ('44444444-4444-4444-8444-000000000003', '33333333-3333-4333-8333-000000000001', NULL, 'regex', '^TKD[0-9]{6,}$', 200, TRUE, 'Regex donasi lama Teladan Kids')
      ON CONFLICT (id) DO NOTHING
    `);
    await client.query(`
      INSERT INTO alert_settings (channel, is_enabled, destination_ref, trigger_dlq, trigger_invalid_signature, trigger_unrouted)
      VALUES
        ('whatsapp', FALSE, 'env://ALERT_WHATSAPP_WEBHOOK', TRUE, TRUE, TRUE),
        ('telegram', FALSE, 'env://ALERT_TELEGRAM_BOT_TOKEN', TRUE, TRUE, TRUE),
        ('email', FALSE, 'env://ALERT_EMAIL_TO', TRUE, TRUE, TRUE)
      ON CONFLICT (channel) DO NOTHING
    `);
    await client.query(`
      INSERT INTO admin_notes (slug, title, content)
      VALUES (
        'dlq-sop',
        'SOP penanganan DLQ',
        '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Jika job masuk DLQ, cek kesehatan webhook platform, lalu Retry Now dengan alasan yang jelas."}]}]}'::jsonb
      )
      ON CONFLICT (slug) DO NOTHING
    `);

    const existing = await client.query(
      "SELECT 1 FROM payment_transactions WHERE order_id = $1 LIMIT 1",
      ["TK-20261224-000101"],
    );
    if (!existing.rowCount && process.env.NODE_ENV !== "production") {
      const scenarioSql = await readFile(path.join(process.cwd(), "drizzle/seed/scenarios.sql"), "utf8");
      await client.query(scenarioSql);
    } else {
      console.log("Seed skenario sudah ada atau dilewati.");
    }

    await client.query(`
      INSERT INTO payment_transactions (
        id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
        normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
        payment_method, payment_channel, gross_amount, paid_at, last_inbound_callback_id,
        status_version, callback_count, metadata
      ) VALUES
      ('55555555-5555-4555-8555-000000000301', '11111111-1111-4111-8111-000000000001',
       '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
       'TK-20261224-000301', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3301',
       'PAID', 'PENDING', 'settlement', '200', 'accept',
       'qris', 'gopay', 89000.00, now() - interval '40 minutes', '66666666-6666-4666-8666-000000000301',
       1, 1, '{"product":"Kelas Musik Anak"}'::jsonb)
      ON CONFLICT (id) DO NOTHING
    `);
    await client.query(`
      INSERT INTO inbound_callbacks (
        id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
        order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
        idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
        http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
      ) VALUES
      ('66666666-6666-4666-8666-000000000301', '11111111-1111-4111-8111-000000000001',
       '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
       '44444444-4444-4444-8444-000000000001', '55555555-5555-4555-8555-000000000301',
       'TK-20261224-000301', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3301', 'settlement', '200', 'PAID',
       'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3301:settlement:200:accept', FALSE, TRUE,
       '{"content-type":"application/json"}'::jsonb,
       '{"order_id":"TK-20261224-000301","transaction_status":"settlement","gross_amount":"89000.00"}'::jsonb,
       '103.208.23.10', 200, 40, 'processed', 'routed', now() - interval '40 minutes', now() - interval '40 minutes')
      ON CONFLICT (id) DO NOTHING
    `);
    await client.query(`
      INSERT INTO delivery_jobs (
        id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
        payload, target_url, status, attempt_count, max_attempts, next_retry_at, last_http_status, last_error, dead_lettered_at
      ) VALUES
      ('77777777-7777-4777-8777-000000000301', 'eeeeeeee-eeee-4eee-8eee-000000000301',
       '55555555-5555-4555-8555-000000000301', '66666666-6666-4666-8666-000000000301',
       '33333333-3333-4333-8333-000000000001', 'payment.paid', 'PAID',
       '{"event_type":"payment.paid","data":{"order_id":"TK-20261224-000301","status":"PAID"}}'::jsonb,
       'https://teladankids.com/api/webhooks/payment-orchestrator', 'dead', 10, 10, now(), 503,
       'Platform returned 503; max_attempts reached -> DLQ', now() - interval '10 minutes')
      ON CONFLICT (id) DO NOTHING
    `);
    await client.query(`
      INSERT INTO payment_transactions (
        id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
        normalized_status, previous_status, vendor_status, vendor_status_code,
        payment_method, payment_channel, gross_amount, paid_at, last_inbound_callback_id, callback_count
      ) VALUES
      ('55555555-5555-4555-8555-000000000302', '11111111-1111-4111-8111-000000000001',
       '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
       'BLU-20261224-000302', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3302',
       'PAID', 'PENDING', 'settlement', '200',
       'bank_transfer', 'bca', 199000.00, now() - interval '20 minutes', '66666666-6666-4666-8666-000000000302', 1)
      ON CONFLICT (id) DO NOTHING
    `);
    await client.query(`
      INSERT INTO inbound_callbacks (
        id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
        order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
        idempotency_key, signature_valid, raw_payload, processing_status, routing_status
      ) VALUES
      ('66666666-6666-4666-8666-000000000302', '11111111-1111-4111-8111-000000000001',
       '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
       '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000302',
       'BLU-20261224-000302', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3302', 'settlement', '200', 'PAID',
       'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3302:settlement:200:-', TRUE,
       '{"order_id":"BLU-20261224-000302"}'::jsonb, 'processed', 'routed')
      ON CONFLICT (id) DO NOTHING
    `);
    await client.query(`
      INSERT INTO delivery_jobs (
        id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
        payload, target_url, status, attempt_count, max_attempts, next_retry_at, last_http_status, last_error
      ) VALUES
      ('77777777-7777-4777-8777-000000000302', 'eeeeeeee-eeee-4eee-8eee-000000000302',
       '55555555-5555-4555-8555-000000000302', '66666666-6666-4666-8666-000000000302',
       '33333333-3333-4333-8333-000000000002', 'payment.paid', 'PAID',
       '{"event_type":"payment.paid","data":{"order_id":"BLU-20261224-000302"}}'::jsonb,
       'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'retrying', 3, 10, now() + interval '2 minutes',
       503, 'Platform returned 503')
      ON CONFLICT (id) DO NOTHING
    `);

    await client.query("COMMIT");
    console.log("Seed selesai.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
