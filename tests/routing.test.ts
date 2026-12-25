import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickRoutingRule } from "../lib/routing/match";

const rules = [
  { match_type: "prefix", pattern: "TK-", priority: 100, platform: "teladankids.com" },
  { match_type: "prefix", pattern: "BLU-", priority: 100, platform: "bisnislevelup.id" },
  { match_type: "regex", pattern: "^TKD[0-9]{6,}$", priority: 200, platform: "teladankids.com" },
];

describe("routing order_id", () => {
  it("mengarahkan prefix TK- ke teladankids.com", () => {
    assert.equal(pickRoutingRule("TK-20261224-000101", rules)?.platform, "teladankids.com");
  });

  it("mengarahkan prefix BLU- ke bisnislevelup.id", () => {
    assert.equal(pickRoutingRule("BLU-20261224-000201", rules)?.platform, "bisnislevelup.id");
  });

  it("mengembalikan null untuk order yang tidak cocok", () => {
    assert.equal(pickRoutingRule("LEGACY-998877", rules), null);
  });

  it("tidak merutekan order_id tes dashboard Midtrans", () => {
    assert.equal(
      pickRoutingRule("payment_notif_test_M276647910_16d8a176-dae5-479a-a255-9c58c45643ed", rules),
      null,
    );
  });

  it("mencocokkan regex donasi lama", () => {
    assert.equal(pickRoutingRule("TKD123456", rules)?.platform, "teladankids.com");
  });
});
