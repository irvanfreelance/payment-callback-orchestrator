import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

describe("seed SQL idempotency", () => {
  it("setiap INSERT di scenarios.sql memakai ON CONFLICT", () => {
    const sql = readFileSync(path.join(process.cwd(), "drizzle/seed/scenarios.sql"), "utf8");
    const insertCount = (sql.match(/INSERT INTO/g) ?? []).length;
    const conflictCount = (sql.match(/ON CONFLICT/g) ?? []).length;
    assert.ok(insertCount > 0);
    assert.equal(conflictCount, insertCount);
  });

  it("seed.ts memakai ON CONFLICT pada data dasar", () => {
    const seed = readFileSync(path.join(process.cwd(), "drizzle/seed/seed.ts"), "utf8");
    assert.match(seed, /ON CONFLICT \(code\) DO UPDATE/);
    assert.match(seed, /ON CONFLICT \(vendor_id, label\) DO UPDATE/);
    assert.match(seed, /ON CONFLICT \(id\) DO NOTHING/);
  });
});
