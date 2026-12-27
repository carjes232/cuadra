import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pkg from "../package.json" with { type: "json" };
import lock from "../package-lock.json" with { type: "json" };

test("private package, changelog and lockfile match", () => {
  assert.equal(pkg.private, true);
  assert.equal(pkg.license, "MIT");
  assert.equal(lock.packages[""].license, pkg.license);
  assert.match(readFileSync("LICENSE", "utf8"), /^MIT License/);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[""].version, pkg.version);
  assert.deepEqual(lock.packages[""].engines, pkg.engines);
  const latest = readFileSync("CHANGELOG.md", "utf8").match(
    /^## (\d+\.\d+\.\d+)\b/m,
  );
  assert.equal(latest?.[1], pkg.version);
});
test("locked packages retain licenses and integrity without profile links", () => {
  for (const [path, p] of Object.entries(lock.packages)) {
    if (!path) continue;
    assert.ok(p.license, path);
    assert.match(p.integrity, /^sha512-/);
    assert.equal(new URL(p.resolved).origin, "https://registry.npmjs.org");
    assert.equal(
      p.funding,
      undefined,
      "Run npm run refresh to remove optional funding metadata.",
    );
  }
});
