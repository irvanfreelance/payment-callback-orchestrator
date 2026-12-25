-- Midtrans Payment Notification URL test memakai order_id 66 karakter
-- (`payment_notif_test_` + merchant_id + UUID). Kolom dan CHECK harus >= 128.

BEGIN;

ALTER TABLE payment_transactions
    ALTER COLUMN order_id TYPE VARCHAR(128);

ALTER TABLE inbound_callbacks
    ALTER COLUMN order_id TYPE VARCHAR(128);

ALTER TABLE payment_transactions
    DROP CONSTRAINT IF EXISTS ck_payment_transactions_order_id;

ALTER TABLE payment_transactions
    ADD CONSTRAINT ck_payment_transactions_order_id
    CHECK (order_id ~ '^[A-Za-z0-9._~-]{1,128}$');

COMMIT;
