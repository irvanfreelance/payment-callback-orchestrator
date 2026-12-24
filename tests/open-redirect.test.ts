import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeInternalPath } from "../lib/security/redirect";

describe("open redirect protection", () => {
  it("mengizinkan path relatif internal", () => {
    assert.equal(safeInternalPath("/admin/retry-center"), "/admin/retry-center");
    assert.equal(safeInternalPath("/admin?tab=dlq"), "/admin?tab=dlq");
  });

  it("menolak URL absolut dan protocol-relative", () => {
    assert.equal(safeInternalPath("https://evil.example"), "/admin");
    assert.equal(safeInternalPath("//evil.example"), "/admin");
    assert.equal(safeInternalPath("/\\evil.example"), "/admin");
    assert.equal(safeInternalPath("admin"), "/admin");
  });

  it("memakai fallback bila next kosong", () => {
    assert.equal(safeInternalPath(null), "/admin");
    assert.equal(safeInternalPath(""), "/admin");
  });
});
