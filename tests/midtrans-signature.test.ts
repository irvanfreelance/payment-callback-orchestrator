import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { midtransAdapter, verifyMidtransSignature } from "../lib/vendors/midtrans";

function sign(orderId: string, statusCode: string, grossAmount: string, serverKey: string): string {
  return createHash("sha512").update(orderId + statusCode + grossAmount + serverKey).digest("hex");
}

describe("Midtrans signature", () => {
  it("menerima signature SHA-512 yang valid", () => {
    const signature = sign("TK-20261224-000101", "200", "150000.00", "server-key");
    assert.equal(
      verifyMidtransSignature({
        orderId: "TK-20261224-000101",
        statusCode: "200",
        grossAmount: "150000.00",
        serverKey: "server-key",
        signatureKey: signature,
      }),
      true,
    );
  });

  it("menolak signature yang diubah", () => {
    const signature = sign("TK-20261224-000101", "200", "150000.00", "server-key");
    assert.equal(
      verifyMidtransSignature({
        orderId: "TK-20261224-000101",
        statusCode: "200",
        grossAmount: "150000.00",
        serverKey: "server-key",
        signatureKey: signature.replace(/a/g, "b"),
      }),
      false,
    );
  });

  it("adapter menolak payload tanpa field wajib", () => {
    assert.equal(midtransAdapter.verifySignature({ order_id: "TK-1" }, "server-key"), false);
  });
});
