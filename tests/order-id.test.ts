import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { midtransAdapter, verifyMidtransSignature } from "../lib/vendors/midtrans";
import {
  isMidtransDashboardTestOrderId,
  isValidOrderId,
  midtransTestNotificationAck,
  ORDER_ID_MAX_LENGTH,
} from "../lib/vendors/order-id";

const MIDTRANS_DASHBOARD_TEST_ORDER_ID =
  "payment_notif_test_M276647910_16d8a176-dae5-479a-a255-9c58c45643ed";

function sign(orderId: string, statusCode: string, grossAmount: string, serverKey: string): string {
  return createHash("sha512").update(orderId + statusCode + grossAmount + serverKey).digest("hex");
}

describe("order_id validation", () => {
  it("menerima order_id tes Midtrans sepanjang 66 karakter", () => {
    assert.equal(MIDTRANS_DASHBOARD_TEST_ORDER_ID.length, 66);
    assert.equal(isValidOrderId(MIDTRANS_DASHBOARD_TEST_ORDER_ID), true);
  });

  it("menolak order_id yang lebih panjang dari 128 karakter", () => {
    assert.equal(ORDER_ID_MAX_LENGTH, 128);
    assert.equal(isValidOrderId("A".repeat(128)), true);
    assert.equal(isValidOrderId("A".repeat(129)), false);
  });

  it("menolak order_id kosong atau berisi karakter terlarang", () => {
    assert.equal(isValidOrderId(""), false);
    assert.equal(isValidOrderId("TK 123"), false);
    assert.equal(isValidOrderId("TK/123"), false);
  });
});

describe("Midtrans dashboard test notification", () => {
  it("mengenali prefix payment_notif_test_", () => {
    assert.equal(isMidtransDashboardTestOrderId(MIDTRANS_DASHBOARD_TEST_ORDER_ID), true);
    assert.equal(isMidtransDashboardTestOrderId("TK-20261224-000101"), false);
  });

  it("mengembalikan ACK 200 tanpa menandai order sebagai transaksi nyata", () => {
    const ack = midtransTestNotificationAck(MIDTRANS_DASHBOARD_TEST_ORDER_ID);
    assert.equal(ack.status, 200);
    assert.deepEqual(ack.body, {
      status: "ok",
      test_notification: true,
      order_id: MIDTRANS_DASHBOARD_TEST_ORDER_ID,
    });
  });

  it("tetap memverifikasi signature SHA-512 untuk order_id tes 66 karakter", () => {
    const signature = sign(MIDTRANS_DASHBOARD_TEST_ORDER_ID, "200", "105000.00", "server-key");
    assert.equal(
      verifyMidtransSignature({
        orderId: MIDTRANS_DASHBOARD_TEST_ORDER_ID,
        statusCode: "200",
        grossAmount: "105000.00",
        serverKey: "server-key",
        signatureKey: signature,
      }),
      true,
    );
    assert.equal(
      midtransAdapter.verifySignature(
        {
          order_id: MIDTRANS_DASHBOARD_TEST_ORDER_ID,
          status_code: "200",
          gross_amount: "105000.00",
          signature_key: signature,
        },
        "server-key",
      ),
      true,
    );
    assert.equal(
      midtransAdapter.verifySignature(
        {
          order_id: MIDTRANS_DASHBOARD_TEST_ORDER_ID,
          status_code: "200",
          gross_amount: "105000.00",
          signature_key: "invalid-signature",
        },
        "server-key",
      ),
      false,
    );
  });
});
