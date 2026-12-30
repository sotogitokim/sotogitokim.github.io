export type Slot = {
  id: string;
  date: string;
  time: string;
  minutes: number | null;
  status: string;
  title: string | null;
};
export function mins(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
export function clock(minutes: number) {
  return [Math.floor(minutes / 60) % 24, minutes % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function rangeText(r: Pick<Slot, "time" | "minutes">) {
  if (!r.minutes) return r.time;
  const end = mins(r.time) + r.minutes;
  return r.time + "~" + (end >= 1440 ? "다음날 " : "") + clock(end);
}
// Treat all KST wall-clock values alike, regardless of the browser time zone.
export const atMinute = (date: string, time: string) =>
  Date.parse(date) / 60000 + mins(time);
export const inactive = (status: string) =>
  status === "CANCELLED" || status === "NO_SHOW";
export function intersects(slot: Slot, from: number, until: number) {
  const start = atMinute(slot.date, slot.time);
  return (
    !inactive(slot.status) &&
    start < until &&
    start + Math.max(1, slot.minutes ?? 0) > from
  );
}
export function slotOfHoliday(event: {
  id: string;
  start: string;
  end: string;
  title: string | null;
}): Slot {
  return {
    id: event.id,
    date: event.start.slice(0, 10),
    time: event.start.slice(11),
    minutes:
      (Date.parse(event.end + "Z") - Date.parse(event.start + "Z")) / 60000,
    title: event.title,
    status: "HOLIDAY",
  };
}
export function overlapLabel(s: Slot, label: (status: string) => string) {
  const range =
    s.status === "HOLIDAY"
      ? s.time +
        " ~ " +
        new Date((atMinute(s.date, s.time) + (s.minutes ?? 0)) * 60000)
          .toISOString()
          .slice(0, 16)
          .replace("T", " ")
      : rangeText(s);
  return [s.date, range, s.title, label(s.status)].filter(Boolean).join(" · ");
}
type Schedule = {
  rows: Slot[];
  carry?: Slot[];
  events: (Parameters<typeof slotOfHoliday>[0] & { kind: string })[];
};
export function localSlots(data: Schedule): Slot[] {
  return [
    ...data.rows,
    ...(data.carry ?? []),
    ...data.events.filter((e) => e.kind === "HOLIDAY").map(slotOfHoliday),
  ];
}
export function conflicts(
  slots: Slot[],
  from: number,
  until: number,
  id?: string,
) {
  const found = new Map<string, Slot>();
  for (const slot of slots) {
    if (slot.id !== id && intersects(slot, from, until))
      found.set(slot.id, slot);
  }
  return [...found.values()];
}
export const dayOf = (minute: number) =>
  new Date(minute * 60000).toISOString().slice(0, 10);
export function lookupWindow(
  from: number,
  until: number,
  get: (key: string) => Schedule | undefined,
) {
  const first = dayOf(from),
    last = dayOf(until - 1);
  const data = get(first.slice(0, 7));
  if (data?.carry && first.slice(0, 7) === last.slice(0, 7))
    return { slots: localSlots(data) };
  const next = get(last.slice(0, 7));
  if (data?.carry && next?.carry && until - from <= 1440)
    return { slots: [...localSlots(data), ...localSlots(next)] };
  return { start: first, end: dayOf(until - 1 + 1440) };
}

// Keep one short-lived lookup per open editor. A time edit within the same
// dates can reuse even an in-flight request, but must use the latest times.
export function overlapChecker(
  get: (key: string) => Schedule | undefined,
  fetchSlots: (
    start: string,
    end: string,
    signal: AbortSignal,
  ) => Promise<Slot[]>,
  display: (slots: Slot[]) => void,
  failed: () => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let query:
    | {
        start: string;
        end: string;
        controller: AbortController;
        slots?: Slot[];
        expires: number;
      }
    | undefined;
  let latest: (slots: Slot[]) => void;
  function clear() {
    clearTimeout(timer);
    query?.controller.abort();
    query = undefined;
    display([]);
  }
  function check(from: number, until: number, id?: string) {
    latest = (slots) => display(conflicts(slots, from, until, id));
    const result = lookupWindow(from, until, get);
    if (result.slots) {
      clear();
      latest(result.slots);
      return;
    }
    const { start, end } = result;
    if (
      query &&
      query.start <= start &&
      query.end >= end &&
      query.expires > Date.now()
    ) {
      if (query.slots) latest(query.slots);
      return;
    }
    clear();
    const controller = new AbortController();
    query = { start, end, controller, expires: Infinity };
    timer = setTimeout(async () => {
      try {
        const slots = await fetchSlots(start, end, controller.signal);
        if (query?.controller !== controller) return;
        query.slots = slots;
        query.expires = Date.now() + 60000;
        latest(slots);
      } catch {
        if (query?.controller !== controller) return;
        query = undefined;
        failed();
      }
    }, 300);
  }
  return { clear, check };
}
