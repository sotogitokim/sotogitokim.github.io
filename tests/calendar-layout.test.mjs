import test from "node:test";
import assert from "node:assert/strict";
import { weekBars } from "../src/admin/calendar-layout.ts";

test("a multi-week guest visit clips to the month and ends before midnight's day", () => {
  const visit = { start: "2027-01-30T12:00", end: "2027-02-09T00:00" };
  const first = ["", ...[1, 2, 3, 4, 5, 6].map((d) => "2027-02-0" + d)];
  assert.deepEqual(weekBars([visit], first), [
    { event: visit, first: 1, last: 6, lane: 0 },
  ]);
  assert.deepEqual(
    weekBars([visit], ["2027-02-07", "2027-02-08", "2027-02-09"]),
    [{ event: visit, first: 0, last: 1, lane: 0 }],
  );
});
test("overlaps get separate lanes and free lanes are reused", () => {
  const events = [
    [1, 4],
    [1, 2],
    [2, 3],
  ].map(([a, b]) => ({
    start: "2027-01-0" + a + "T00:00",
    end: "2027-01-0" + b + "T00:00",
  }));
  assert.deepEqual(
    weekBars(events, ["2027-01-01", "2027-01-02", "2027-01-03"]).map(
      (b) => b.lane,
    ),
    [0, 1, 1],
  );
});
