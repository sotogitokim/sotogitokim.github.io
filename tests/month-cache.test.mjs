import assert from "node:assert/strict";
import test from "node:test";
import { monthCache } from "../src/admin/month-cache.ts";

test("monthly lists keep three recent months, including empty ones", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const cache = monthCache();
  cache.set("2026-12", []);
  cache.set("2027-01", [1]);
  cache.set("2027-02", [2]);
  assert.deepEqual(cache.get("2026-12"), []);
  cache.set("2027-03", [3]);
  assert.equal(cache.get("2027-01"), undefined);
  cache.drop("2027-02");
  assert.equal(cache.get("2027-02"), undefined);
  cache.clear();
  assert.equal(cache.get("2026-12"), undefined);
  assert.equal(cache.get("2027-03"), undefined);
});

test("edits and revisits never extend a list's lifetime", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const cache = monthCache();
  cache.set("2026-12", [1]);
  t.mock.timers.tick(59_000);
  cache.update("2026-12", [2]);
  assert.deepEqual(cache.get("2026-12"), [2]);
  t.mock.timers.tick(1000);
  assert.equal(cache.get("2026-12"), undefined);
  cache.update("2026-12", [3]);
  assert.equal(cache.get("2026-12"), undefined);
});

test("refresh replaces the old timer and delayed timers cannot serve stale data", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const cache = monthCache();
  cache.set("2026-12", [1]);
  t.mock.timers.tick(30_000);
  cache.set("2026-12", [2]);
  t.mock.timers.tick(30_000);
  assert.deepEqual(cache.get("2026-12"), [2]);
  t.mock.timers.setTime(91_000);
  assert.equal(cache.get("2026-12"), undefined);
});
