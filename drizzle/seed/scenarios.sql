-- ---------------------------------------------------------------------
-- 5.1 Vendors
-- ---------------------------------------------------------------------
INSERT INTO payment_vendors (id, code, name, adapter_key, is_active, config) VALUES
('11111111-1111-4111-8111-000000000001', 'midtrans', 'Midtrans', 'midtrans', TRUE,
 '{"signature":"sha512","signature_formula":"order_id+status_code+gross_amount+server_key","max_order_id_length":128,"callback_content_type":"application/json"}'::jsonb),
('11111111-1111-4111-8111-000000000002', 'xendit', 'Xendit', 'xendit', FALSE,
 '{"signature":"callback_token","signature_header":"x-callback-token","order_id_field":"external_id","max_order_id_length":64}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.2 Platforms
-- ---------------------------------------------------------------------
INSERT INTO platforms (id, code, name, domain, webhook_url, webhook_secret_ref, delivery_timeout_ms, max_delivery_attempts, notify_pending, metadata) VALUES
('33333333-3333-4333-8333-000000000001', 'TK',  'Teladan Kids',     'teladankids.com',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 'env://PLATFORM_TK_WEBHOOK_SECRET', 10000, 10, FALSE,
 '{"business":"kelas online anak","pic":"tim finance Teladan Kids"}'::jsonb),
('33333333-3333-4333-8333-000000000002', 'BLU', 'Bisnis Level Up', 'bisnislevelup.id',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 'env://PLATFORM_BLU_WEBHOOK_SECRET', 10000, 10, TRUE,
 '{"business":"kelas & membership bisnis","pic":"tim operasional Bisnis Level Up"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.3 Vendor credentials (shared Midtrans: production + sandbox)
-- ---------------------------------------------------------------------
INSERT INTO vendor_credentials (
    id, vendor_id, platform_id, environment, label, merchant_identifier,
    secret_ref, secret_fingerprint, is_active, is_default, metadata
) VALUES
('22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001', NULL, 'production',
 'Midtrans Production - Shared TK & BLU', 'G123456789',
 'env://MIDTRANS_PROD_SERVER_KEY',
 'sha256:7b1e9c0a4d2f', TRUE, TRUE,
 '{"shared_by":["TK","BLU"],"note":"Server Key tidak disimpan di database"}'::jsonb),
('22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000001', NULL, 'sandbox',
 'Midtrans Sandbox - Shared TK & BLU', 'G987654321',
 'env://MIDTRANS_SANDBOX_SERVER_KEY',
 'sha256:1c4d8e2b9a07', TRUE, TRUE,
 '{"shared_by":["TK","BLU"],"usage":"integration testing"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.4 Routing rules
-- ---------------------------------------------------------------------
INSERT INTO routing_rules (id, platform_id, vendor_id, match_type, pattern, priority, is_active, description) VALUES
('44444444-4444-4444-8444-000000000001', '33333333-3333-4333-8333-000000000001', NULL,
 'prefix', 'TK-',  100, TRUE, 'Prefix standar Teladan Kids: TK-YYYYMMDD-XXXXXX'),
('44444444-4444-4444-8444-000000000002', '33333333-3333-4333-8333-000000000002', NULL,
 'prefix', 'BLU-', 100, TRUE, 'Prefix standar Bisnis Level Up: BLU-YYYYMMDD-XXXXXX'),
('44444444-4444-4444-8444-000000000003', '33333333-3333-4333-8333-000000000001', NULL,
 'regex', '^TKD[0-9]{6,}$', 200, TRUE, 'Contoh regex: format donasi lama Teladan Kids tanpa tanda hubung')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.5 Skenario 1: TK-20261224-000101 - QRIS settlement - delivered 200 OK
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, payment_channel, gross_amount, paid_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000101', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 'TK-20261224-000101', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101',
 'PAID', 'PENDING', 'settlement', '200', 'accept',
 'qris', 'gopay', 150000.00, '2026-12-24 09:15:50+07', '66666666-6666-4666-8666-000000000101',
 1, 1, '{"product":"Kelas Coding Anak - Paket Bulanan"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000101', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 '44444444-4444-4444-8444-000000000001', '55555555-5555-4555-8555-000000000101',
 'TK-20261224-000101', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101:settlement:200:accept', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 09:15:42","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0101","payment_type":"qris","order_id":"TK-20261224-000101","merchant_id":"G123456789","gross_amount":"150000.00","fraud_status":"accept","currency":"IDR","settlement_time":"2026-12-24 09:15:50","acquirer":"gopay"}'::jsonb,
 '103.208.23.10', 200, 42, 'processed', 'routed',
 '2026-12-24 09:15:51+07', '2026-12-24 09:15:51.3+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, completion_method, delivered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000101', 'eeeeeeee-eeee-4eee-8eee-000000000101',
 '55555555-5555-4555-8555-000000000101', '66666666-6666-4666-8666-000000000101',
 '33333333-3333-4333-8333-000000000001', 'payment.paid', 'PAID',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000101","event_type":"payment.paid","platform":{"code":"TK","domain":"teladankids.com"},"vendor":{"code":"midtrans","environment":"production","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3101","status":"settlement"},"data":{"order_id":"TK-20261224-000101","status":"PAID","amount":"150000.00","currency":"IDR","payment_method":"qris","paid_at":"2026-12-24T09:15:50+07:00"}}'::jsonb,
 'https://teladankids.com/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 09:15:51+07', 200, 'webhook', '2026-12-24 09:15:52+07', '2026-12-24 09:15:51+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, created_at
) VALUES
('88888888-8888-4888-8888-000000000101', '77777777-7777-4777-8777-000000000101', 1, 'worker',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000101","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"received":true}', 183, TRUE, '2026-12-24 09:15:52+07')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.6 Skenario 2: BLU-20261224-000201 - BCA VA pending -> settlement (+ duplikat)
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, payment_channel, gross_amount, paid_at, expires_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000201', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201',
 'PAID', 'PENDING', 'settlement', '200', NULL,
 'bank_transfer', 'bca', 499000.00, '2026-12-24 10:42:11+07', '2026-12-25 10:05:00+07',
 '66666666-6666-4666-8666-000000000202',
 2, 3, '{"product":"Membership Bisnis Level Up - 1 Tahun","va_number":"70012081234567890"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
-- (a) pending
('66666666-6666-4666-8666-000000000201', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000201',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201', 'pending', '201', 'PENDING',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201:pending:201:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 10:05:12","transaction_status":"pending","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201","status_message":"midtrans payment notification","status_code":"201","signature_key":"contoh-signature-tidak-asli-0201","payment_type":"bank_transfer","order_id":"BLU-20261224-000201","merchant_id":"G123456789","gross_amount":"499000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012081234567890"}],"expiry_time":"2026-12-25 10:05:00"}'::jsonb,
 '103.208.23.11', 200, 38, 'processed', 'routed',
 '2026-12-24 10:05:13+07', '2026-12-24 10:05:13.2+07'),
-- (b) settlement
('66666666-6666-4666-8666-000000000202', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000201',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201:settlement:200:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 10:05:12","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0202","payment_type":"bank_transfer","order_id":"BLU-20261224-000201","merchant_id":"G123456789","gross_amount":"499000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012081234567890"}],"settlement_time":"2026-12-24 10:42:11"}'::jsonb,
 '103.208.23.11', 200, 45, 'processed', 'routed',
 '2026-12-24 10:42:12+07', '2026-12-24 10:42:12.3+07'),
-- (c) settlement dikirim ulang oleh Midtrans (duplikat, idempotent)
('66666666-6666-4666-8666-000000000203', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000201',
 'BLU-20261224-000201', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201:settlement:200:-', TRUE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 10:05:12","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3201","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0202","payment_type":"bank_transfer","order_id":"BLU-20261224-000201","merchant_id":"G123456789","gross_amount":"499000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012081234567890"}],"settlement_time":"2026-12-24 10:42:11"}'::jsonb,
 '103.208.23.12', 200, 31, 'duplicate', 'not_applicable',
 '2026-12-24 10:47:12+07', '2026-12-24 10:47:12.1+07')
ON CONFLICT (id) DO NOTHING;

-- BLU notify_pending = TRUE, sehingga event pending juga dikirim
INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, completion_method, delivered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000201', 'eeeeeeee-eeee-4eee-8eee-000000000201',
 '55555555-5555-4555-8555-000000000201', '66666666-6666-4666-8666-000000000201',
 '33333333-3333-4333-8333-000000000002', 'payment.pending', 'PENDING',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000201","event_type":"payment.pending","platform":{"code":"BLU","domain":"bisnislevelup.id"},"vendor":{"code":"midtrans","environment":"production","status":"pending"},"data":{"order_id":"BLU-20261224-000201","status":"PENDING","amount":"499000.00","currency":"IDR","payment_method":"bank_transfer","payment_channel":"bca"}}'::jsonb,
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 10:05:13+07', 200, 'webhook', '2026-12-24 10:05:14+07', '2026-12-24 10:05:13+07'),
('77777777-7777-4777-8777-000000000202', 'eeeeeeee-eeee-4eee-8eee-000000000202',
 '55555555-5555-4555-8555-000000000201', '66666666-6666-4666-8666-000000000202',
 '33333333-3333-4333-8333-000000000002', 'payment.paid', 'PAID',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000202","event_type":"payment.paid","platform":{"code":"BLU","domain":"bisnislevelup.id"},"vendor":{"code":"midtrans","environment":"production","status":"settlement"},"data":{"order_id":"BLU-20261224-000201","status":"PAID","previous_status":"PENDING","amount":"499000.00","currency":"IDR","payment_method":"bank_transfer","payment_channel":"bca","paid_at":"2026-12-24T10:42:11+07:00"}}'::jsonb,
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 10:42:12+07', 200, 'webhook', '2026-12-24 10:42:13+07', '2026-12-24 10:42:12+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, created_at
) VALUES
('88888888-8888-4888-8888-000000000201', '77777777-7777-4777-8777-000000000201', 1, 'worker',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000201","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"ok":true}', 211, TRUE, '2026-12-24 10:05:14+07'),
('88888888-8888-4888-8888-000000000202', '77777777-7777-4777-8777-000000000202', 1, 'worker',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000202","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"ok":true}', 197, TRUE, '2026-12-24 10:42:13+07')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.7 Skenario 3: TK-20261224-000102 - GoPay settlement - 503 dua kali -> DLQ -> manual replay OK
--     max_attempts = 2 dipakai agar skenario DLQ ringkas; default produksi = 10
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, payment_channel, gross_amount, paid_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000102', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 'TK-20261224-000102', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102',
 'PAID', 'PENDING', 'settlement', '200', 'accept',
 'gopay', 'gopay', 75000.00, '2026-12-24 13:20:05+07', '66666666-6666-4666-8666-000000000102',
 1, 1, '{"product":"Kelas Menggambar Anak - Paket Satuan"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000102', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000001',
 '44444444-4444-4444-8444-000000000001', '55555555-5555-4555-8555-000000000102',
 'TK-20261224-000102', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102:settlement:200:accept', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 13:19:58","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3102","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0102","payment_type":"gopay","order_id":"TK-20261224-000102","merchant_id":"G123456789","gross_amount":"75000.00","fraud_status":"accept","currency":"IDR","settlement_time":"2026-12-24 13:20:05"}'::jsonb,
 '103.208.23.10', 200, 40, 'processed', 'routed',
 '2026-12-24 13:20:06+07', '2026-12-24 13:20:06.3+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, last_error, completion_method, delivered_at, dead_lettered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000102', 'eeeeeeee-eeee-4eee-8eee-000000000102',
 '55555555-5555-4555-8555-000000000102', '66666666-6666-4666-8666-000000000102',
 '33333333-3333-4333-8333-000000000001', 'payment.paid', 'PAID',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000102","event_type":"payment.paid","platform":{"code":"TK","domain":"teladankids.com"},"vendor":{"code":"midtrans","environment":"production","status":"settlement"},"data":{"order_id":"TK-20261224-000102","status":"PAID","amount":"75000.00","currency":"IDR","payment_method":"gopay","paid_at":"2026-12-24T13:20:05+07:00"}}'::jsonb,
 'https://teladankids.com/api/webhooks/payment-orchestrator', 'delivered', 100, 3, 2,
 '2026-12-24 14:05:00+07', 200, NULL, 'manual_replay', '2026-12-24 14:05:01+07',
 '2026-12-24 13:20:37+07', '2026-12-24 13:20:06+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, error_class, error_message, created_at
) VALUES
('88888888-8888-4888-8888-000000000102', '77777777-7777-4777-8777-000000000102', 1, 'worker',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000102","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 503, 'Service Unavailable', 842, FALSE, 'http_5xx', 'Platform returned 503', '2026-12-24 13:20:07+07'),
('88888888-8888-4888-8888-000000000103', '77777777-7777-4777-8777-000000000102', 2, 'worker',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000102","X-Orchestrator-Delivery-Attempt":"2"}'::jsonb,
 503, 'Service Unavailable', 911, FALSE, 'http_5xx', 'Platform returned 503; max_attempts reached -> DLQ', '2026-12-24 13:20:37+07'),
('88888888-8888-4888-8888-000000000104', '77777777-7777-4777-8777-000000000102', 3, 'manual_replay',
 'https://teladankids.com/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000102","X-Orchestrator-Delivery-Attempt":"3"}'::jsonb,
 200, '{"received":true}', 176, TRUE, NULL, NULL, '2026-12-24 14:05:01+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO replay_audit_logs (
    id, batch_id, action, actor_type, actor_id, reason,
    delivery_job_id, inbound_callback_id, payment_transaction_id, platform_id,
    previous_state, new_state, request_id, ip_address, created_at
) VALUES
('99999999-9999-4999-8999-000000000001', NULL, 'manual_replay', 'admin', 'irvan@lentera-sinergi.com',
 'Endpoint webhook Teladan Kids sudah pulih dari insiden 503; replay job DLQ TK-20261224-000102',
 '77777777-7777-4777-8777-000000000102', '66666666-6666-4666-8666-000000000102',
 '55555555-5555-4555-8555-000000000102', '33333333-3333-4333-8333-000000000001',
 '{"status":"dead","attempt_count":2,"last_http_status":503,"dead_lettered_at":"2026-12-24T13:20:37+07:00"}'::jsonb,
 '{"status":"pending","attempt_count":2,"reset_attempts":false,"next_retry_at":"2026-12-24T14:05:00+07:00"}'::jsonb,
 'req-admin-20261224-0001', '36.85.12.44', '2026-12-24 14:05:00+07')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.8 Skenario 4: BLU-20261224-000202 - BCA VA expire -> EXPIRED
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, previous_status, vendor_status, vendor_status_code,
    payment_method, payment_channel, gross_amount, expires_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000202', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 'BLU-20261224-000202', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202',
 'EXPIRED', 'PENDING', 'expire', '202',
 'bank_transfer', 'bca', 299000.00, '2026-12-24 11:30:00+07', '66666666-6666-4666-8666-000000000205',
 2, 2, '{"product":"Kelas Digital Marketing Bisnis Level Up"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000204', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000202',
 'BLU-20261224-000202', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202', 'pending', '201', 'PENDING',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202:pending:201:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-23 11:30:00","transaction_status":"pending","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202","status_code":"201","signature_key":"contoh-signature-tidak-asli-0204","payment_type":"bank_transfer","order_id":"BLU-20261224-000202","merchant_id":"G123456789","gross_amount":"299000.00","currency":"IDR","va_numbers":[{"bank":"bca","va_number":"70012089876543210"}],"expiry_time":"2026-12-24 11:30:00"}'::jsonb,
 '103.208.23.11', 200, 36, 'processed', 'routed',
 '2026-12-23 11:30:01+07', '2026-12-23 11:30:01.2+07'),
('66666666-6666-4666-8666-000000000205', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', '33333333-3333-4333-8333-000000000002',
 '44444444-4444-4444-8444-000000000002', '55555555-5555-4555-8555-000000000202',
 'BLU-20261224-000202', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202', 'expire', '202', 'EXPIRED',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202:expire:202:-', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-23 11:30:00","transaction_status":"expire","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3202","status_message":"midtrans payment notification","status_code":"202","signature_key":"contoh-signature-tidak-asli-0205","payment_type":"bank_transfer","order_id":"BLU-20261224-000202","merchant_id":"G123456789","gross_amount":"299000.00","currency":"IDR"}'::jsonb,
 '103.208.23.11', 200, 39, 'processed', 'routed',
 '2026-12-24 11:30:04+07', '2026-12-24 11:30:04.2+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_jobs (
    id, event_id, payment_transaction_id, inbound_callback_id, platform_id, event_type, normalized_status,
    payload, target_url, status, priority, attempt_count, max_attempts, next_retry_at,
    last_http_status, completion_method, delivered_at, created_at
) VALUES
('77777777-7777-4777-8777-000000000205', 'eeeeeeee-eeee-4eee-8eee-000000000205',
 '55555555-5555-4555-8555-000000000202', '66666666-6666-4666-8666-000000000205',
 '33333333-3333-4333-8333-000000000002', 'payment.expired', 'EXPIRED',
 '{"event_id":"eeeeeeee-eeee-4eee-8eee-000000000205","event_type":"payment.expired","platform":{"code":"BLU","domain":"bisnislevelup.id"},"vendor":{"code":"midtrans","environment":"production","status":"expire","status_code":"202"},"data":{"order_id":"BLU-20261224-000202","status":"EXPIRED","previous_status":"PENDING","amount":"299000.00","currency":"IDR","payment_method":"bank_transfer","payment_channel":"bca"}}'::jsonb,
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator', 'delivered', 100, 1, 10,
 '2026-12-24 11:30:04+07', 200, 'webhook', '2026-12-24 11:30:05+07', '2026-12-24 11:30:04+07')
ON CONFLICT (id) DO NOTHING;

INSERT INTO delivery_attempts (
    id, delivery_job_id, attempt_no, trigger_source, request_url, request_headers,
    response_status, response_body, duration_ms, succeeded, created_at
) VALUES
('88888888-8888-4888-8888-000000000205', '77777777-7777-4777-8777-000000000205', 1, 'worker',
 'https://bisnislevelup.id/api/webhooks/payment-orchestrator',
 '{"Content-Type":"application/json","X-Orchestrator-Event-Id":"eeeeeeee-eeee-4eee-8eee-000000000205","X-Orchestrator-Delivery-Attempt":"1"}'::jsonb,
 200, '{"ok":true}', 205, TRUE, '2026-12-24 11:30:05+07')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5.9 Skenario 5: LEGACY-998877 - tidak cocok rule mana pun -> unrouted
-- ---------------------------------------------------------------------
INSERT INTO payment_transactions (
    id, vendor_id, vendor_credential_id, platform_id, order_id, vendor_transaction_id,
    normalized_status, vendor_status, vendor_status_code, fraud_status,
    payment_method, gross_amount, paid_at, last_inbound_callback_id,
    status_version, callback_count, metadata
) VALUES
('55555555-5555-4555-8555-000000000999', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', NULL,
 'LEGACY-998877', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999',
 'PAID', 'settlement', '200', 'accept',
 'qris', 125000.00, '2026-12-24 15:10:20+07', '66666666-6666-4666-8666-000000000999',
 1, 1, '{"note":"Order dibuat sebelum standarisasi prefix; menunggu override admin"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inbound_callbacks (
    id, vendor_id, vendor_credential_id, platform_id, routing_rule_id, payment_transaction_id,
    order_id, vendor_transaction_id, vendor_status, vendor_status_code, normalized_status,
    idempotency_key, is_duplicate, signature_valid, raw_headers, raw_payload, source_ip,
    http_status_acked, ack_latency_ms, processing_status, routing_status, received_at, processed_at
) VALUES
('66666666-6666-4666-8666-000000000999', '11111111-1111-4111-8111-000000000001',
 '22222222-2222-4222-8222-000000000001', NULL, NULL,
 '55555555-5555-4555-8555-000000000999',
 'LEGACY-998877', '7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999', 'settlement', '200', 'PAID',
 'midtrans:7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999:settlement:200:accept', FALSE, TRUE,
 '{"content-type":"application/json","user-agent":"Veritrans"}'::jsonb,
 '{"transaction_time":"2026-12-24 15:10:12","transaction_status":"settlement","transaction_id":"7f3c2a1e-5b6d-4c8e-9a10-11aa22bb3999","status_message":"midtrans payment notification","status_code":"200","signature_key":"contoh-signature-tidak-asli-0999","payment_type":"qris","order_id":"LEGACY-998877","merchant_id":"G123456789","gross_amount":"125000.00","fraud_status":"accept","currency":"IDR","settlement_time":"2026-12-24 15:10:20","acquirer":"gopay"}'::jsonb,
 '103.208.23.12', 200, 41, 'processed', 'unrouted',
 '2026-12-24 15:10:21+07', '2026-12-24 15:10:21.3+07')
ON CONFLICT (id) DO NOTHING;

-- Tidak ada delivery_jobs untuk LEGACY-998877 sampai admin melakukan override routing.
