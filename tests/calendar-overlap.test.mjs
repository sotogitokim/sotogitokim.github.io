import test from "node:test";
import assert from "node:assert/strict";
import {
  atMinute,
  overlapChecker,
  lookupWindow,
  conflicts,
} from "../src/admin/calendar-overlap.ts";
import { patchMonth } from "../src/admin/calendar-data.ts";
import { monthCache } from "../src/admin/month-cache.ts";

const slot = {
  id: "a",
  status: "DESIGN_PENDING",
  date: "2027-01-31",
  time: "23:00",
  minutes: 120,
};
const holiday = {
  id: "h",
  kind: "HOLIDAY",
  start: "2027-01-31T20:00",
  end: "2027-02-01T02:00",
};
const t0 = atMinute("2027-02-01", "00:00");
const empty = () => ({ rows: [], events: [], carry: [] });

test("the first of the month needs no other month to warn about overnight bookings", () => {
  const data = {
    rows: [],
    carry: [slot],
    events: [holiday, { ...holiday, kind: "GUEST_WORK", id: "g" }],
  };
  const { slots } = lookupWindow(t0, t0 + 30, (key) => {
    assert.equal(key, "2027-02");
    return data;
  });
  assert.deepEqual(
    conflicts(slots, t0, t0 + 30).map((s) => s.id),
    ["a", "h"],
  );
  assert.deepEqual(
    conflicts(slots, t0 + 60, t0 + 120).map((s) => s.id),
    ["h"],
  );
  assert.deepEqual(conflicts(slots, t0 + 120, t0 + 121), []);
  assert.equal(conflicts(slots, t0, t0 + 1, "a").length, 1);
});
test("moving, cancelling and deleting a booking updates both cached months", () => {
  const cache = monthCache();
  cache.set("2027-01", empty());
  cache.set("2027-02", empty());
  const save = (saved) =>
    cache.forEach((month, key) =>
      patchMonth(month, key, { kind: "booking", id: "a", saved }),
    );
  save(slot);
  assert.equal(cache.get("2027-02").carry.length, 1);
  const { slots } = lookupWindow(t0 - 15, t0 + 15, cache.get);
  assert.equal(conflicts(slots, t0 - 15, t0 + 15).length, 1);
  save({ ...slot, status: "CANCELLED" });
  assert.equal(cache.get("2027-02").carry.length, 0);
  save({ ...slot, date: "2027-02-03" });
  assert.equal(cache.get("2027-01").rows.length, 0);
  assert.equal(cache.get("2027-02").rows.length, 1);
  save();
  assert.equal(cache.get("2027-02").rows.length, 0);
  cache.clear();
});
test("event patches respect the exclusive midnight boundary", () => {
  const month = empty();
  for (const saved of [
    holiday,
    holiday,
    { ...holiday, end: "2027-02-01T00:00" },
  ]) {
    patchMonth(month, "2027-02", { kind: "event", id: "h", saved });
    assert.equal(month.events.length, saved === holiday ? 1 : 0);
  }
});
test("uncached checks reuse the pending day lookup and ignore superseded responses", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const calls = [];
  let shown;
  const checker = overlapChecker(
    () => undefined,
    (start, end, signal) =>
      new Promise((resolve) => calls.push({ start, end, signal, resolve })),
    (slots) => (shown = slots),
    () => assert.fail(),
  );
  checker.check(t0 + 90, t0 + 100);
  t.mock.timers.tick(300);
  checker.check(t0, t0 + 30);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].start, "2027-02-01");
  assert.equal(calls[0].end, "2027-02-02");
  calls[0].resolve([slot]);
  await Promise.resolve();
  assert.equal(shown.length, 1);
  checker.check(t0 + 100, t0 + 110);
  assert.equal(shown.length, 0);
  t.mock.timers.tick(60001);
  checker.check(t0, t0 + 30);
  t.mock.timers.tick(300);
  assert.equal(calls.length, 2);
  checker.check(t0 + 1440, t0 + 1450);
  assert.ok(calls[1].signal.aborted);
  calls[1].resolve([slot]);
  await Promise.resolve();
  assert.equal(shown.length, 0);
  checker.clear();
  t.mock.timers.tick(300);
  assert.equal(calls.length, 2);
});
