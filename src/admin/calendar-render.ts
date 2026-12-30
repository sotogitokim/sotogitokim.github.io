import { eventName, type CalendarEvent } from "./calendar-events";
import { dayLaneCounts, weekBars } from "./calendar-layout";
import { placeName } from "./work-location";
import { kst } from "./calendar-api";
import { rangeText } from "./calendar-overlap";
import type { Entry, MonthData } from "./calendar-data";
const $ = (id: string) => document.getElementById(id)!;
export function button(label: string, onClick: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = onClick;
  return b;
}
function eventRange(e: CalendarEvent) {
  return [e.start, e.end].map((t) => t.replace("T", " ")).join(" ~ ");
}

export function calendarView(
  month: HTMLInputElement,
  search: HTMLInputElement,
  filter: HTMLSelectElement,
  statusLabel: (status: string) => string,
  onSelect: (date: string) => void,
  openBooking: (id: string) => void,
  openEvent: (date: string, e: CalendarEvent) => void,
) {
  const grid = $("grid"),
    list = $("entries");
  const byDate = new Map<string, Entry[]>(),
    cells = new Map<string, HTMLElement>();
  let visible: CalendarEvent[] = [],
    selected = "",
    legacy = false;
  function selectDay(date: string) {
    cells.get(selected)?.classList.remove("selected");
    selected = date;
    onSelect(date);
    cells.get(date)?.classList.add("selected");
    list.replaceChildren();
    for (const e of visible) {
      if (e.start.slice(0, 10) <= selected && e.end > selected + "T00:00")
        list.append(
          button(eventName(e) + " · " + eventRange(e), () =>
            openEvent(selected, e),
          ),
        );
    }
    for (const r of byDate.get(selected) ?? []) {
      list.append(
        button(
          [r.code, statusLabel(r.status), rangeText(r), r.title]
            .filter(Boolean)
            .join(" · "),
          () => openBooking(r.id),
        ),
      );
    }
    if (legacy)
      for (const item of list.querySelectorAll("button")) item.disabled = true;
    $("date-title").textContent =
      selected + " · " + list.childElementCount + "건";
    if (!list.childElementCount) list.textContent = "표시할 일정이 없습니다.";
  }
  function render(data: MonthData, date: string) {
    const { rows, events } = data;
    legacy = !!data.legacy;
    for (const id of ["create-event", "create", "add", "clear-month"])
      $(id).hidden = legacy;
    cells.clear();
    grid.replaceChildren();
    const [year, m] = month.value.split("-").map(Number);
    if (!m) return;
    const offset = new Date(year, m - 1, 1).getDay(),
      days = new Date(year, m, 0).getDate();
    const query = search.value.trim().toLowerCase();
    const matches = rows.filter(
      (r) =>
        (!filter.value || filter.value === r.status) &&
        [r.code, r.name, r.title].join(" ").toLowerCase().includes(query),
    );
    visible = events.filter(
      (e) =>
        (!filter.value || filter.value === e.kind) &&
        eventName(e).toLowerCase().includes(query),
    );
    byDate.clear();
    for (const row of matches) {
      const group = byDate.get(row.date);
      if (group) group.push(row);
      else byDate.set(row.date, [row]);
    }
    const today = kst();
    let lanes: number[] = [];
    for (let i = 0; i < Math.ceil((days + offset) / 7) * 7; i++) {
      const day = i - offset + 1,
        cell = document.createElement("div");
      const week = Math.floor(i / 7) + 1;
      if (i % 7 === 0) {
        const dates = Array.from({ length: 7 }, (_, j) =>
          day + j < 1 || day + j > days
            ? ""
            : month.value + "-" + String(day + j).padStart(2, "0"),
        );
        const bars = weekBars(visible, dates);
        lanes = dayLaneCounts(bars);
        for (const { event, first, last, lane } of bars) {
          const bar = button(
            event.kind === "HOLIDAY" ? event.title || "휴일" : placeName(event),
            () => openEvent(selected, event),
          );
          bar.className = "event-bar " + event.kind;
          bar.title = eventName(event) + " · " + eventRange(event);
          bar.setAttribute("aria-label", bar.title);
          bar.style.gridColumn = first + 1 + " / " + (last + 2);
          bar.style.gridRow = String(week);
          bar.style.marginTop = 2.05 + lane * 1.5 + "rem";
          grid.append(bar);
        }
      }
      cell.style.gridArea = week + " / " + ((i % 7) + 1);
      grid.append(cell);
      if (day < 1 || day > days) {
        cell.className = "empty";
        continue;
      }
      const date = month.value + "-" + String(day).padStart(2, "0");
      cell.className = "day";
      cells.set(date, cell);
      const number = button(String(day), () => selectDay(date));
      number.setAttribute("aria-label", date);
      if (date === today) number.className = "today";
      number.style.marginBottom = lanes[i % 7] * 1.5 + "rem";
      cell.append(number);
      cell.onclick = (e) => {
        if (e.target === cell) selectDay(date);
      };
      for (const r of byDate.get(date) ?? []) {
        const range = rangeText(r);
        const title = [
          range,
          r.title,
          r.name || r.code,
          r.name ? r.code : "",
          statusLabel(r.status),
          placeName(r),
          r.minutes ? r.minutes + "분" : "",
        ]
          .filter(Boolean)
          .join(" · ");
        const [startLabel, endLabel] = range.split("~");
        const block = button(startLabel, () => selectDay(date));
        if (endLabel) {
          const end = document.createElement("span");
          end.className = "end-time";
          end.textContent = "~" + endLabel;
          block.append(end);
        }
        block.className = "block";
        block.dataset.status = r.status;
        block.title = title;
        block.setAttribute("aria-label", title);
        const name = document.createElement("span");
        name.textContent =
          (r.title || r.name || r.code) + " · " + statusLabel(r.status);
        block.append(name);
        cell.append(block);
      }
    }
    selectDay(date);
    $("notice").textContent =
      month.value +
      " · " +
      (matches.length + visible.length) +
      "건" +
      (legacy
        ? " · 예약 목록만 표시 중입니다. 서버 업데이트 후 새로고침해 주세요."
        : "");
  }

  return render;
}
