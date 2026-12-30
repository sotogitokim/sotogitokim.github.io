import type { CalendarEvent } from "./calendar-events";
import type { Place } from "./work-location";
import { atMinute, inactive, type Slot } from "./calendar-overlap.ts";
export type Entry = Slot & Place & { code: string; name: string | null };
export type MonthData = {
  legacy?: boolean;
  rows: Entry[];
  events: CalendarEvent[];
  carry?: Slot[];
};
export type Change =
  | { kind: "event"; id: string; saved?: CalendarEvent }
  | { kind: "booking"; id: string; saved?: Entry };
export function patchMonth(data: MonthData, key: string, change: Change) {
  const boundary = key + "-01";
  if (change.kind === "event") {
    const { saved, id } = change;
    data.events = data.events.filter((e) => e.id !== id);
    if (
      saved &&
      saved.start.slice(0, 7) <= key &&
      saved.end > boundary + "T00:00"
    ) {
      data.events.push(saved);
      data.events.sort(
        (a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end),
      );
    }
    return;
  }
  const { saved, id } = change;
  data.rows = data.rows.filter((r) => r.id !== id);
  if (data.carry) data.carry = data.carry.filter((r) => r.id !== id);
  if (!saved) return;
  if (saved.date.slice(0, 7) === key) {
    data.rows.push(saved);
    data.rows.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.time.localeCompare(b.time) ||
        a.code.localeCompare(b.code),
    );
  } else if (
    data.carry &&
    saved.date < boundary &&
    !inactive(saved.status) &&
    atMinute(saved.date, saved.time) + (saved.minutes ?? 0) >
      atMinute(boundary, "00:00")
  ) {
    const { date, time, minutes, status, title } = saved;
    data.carry.push({ id, date, time, minutes, status, title });
  }
}
