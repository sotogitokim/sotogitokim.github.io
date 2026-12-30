import { resizeText } from "./resize-text";
import { initEvents, eventName, type CalendarEvent } from "./calendar-events";
import { weekBars } from "./calendar-layout";
import { parseBooking } from "./booking-parser";
import { uploadPhotos } from "./calendar-upload";
import { finishQuery } from "./auth";
import { monthCache } from "./month-cache";
import { initPlace, placeName, type Place } from "./work-location";
import { kst, request, type Currency } from "./calendar-api";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const form = $<HTMLFormElement>("booking"),
  dialog = $<HTMLDialogElement>("editor"),
  month = $<HTMLInputElement>("month"),
  search = $<HTMLInputElement>("search"),
  filter = $<HTMLSelectElement>("filter"),
  files = $<HTMLInputElement>("files");
const field = (name: string) =>
  form.elements.namedItem(name) as HTMLInputElement;
const statusLabel = (value: string) =>
  value === "BLOCKED"
    ? "작업 불가"
    : (Array.from(filter.options).find((o) => o.value === value)?.text ??
      value);
const places = initPlace();
type Entry = Place & {
  title: string | null;
  id: string;
  name: string | null;
  code: string;
  date: string;
  time: string;
  minutes: number | null;
  status: string;
};
type Values = Record<string, string | boolean | number | null>;
type Detail = Place & {
  title: string | null;
  currency: Currency;
  id: string;
  booking_code: string;
  updated_at: string;
  locked: boolean;
  customer: Values | null;
  consent: Values;
  tattoos: Values[];
  images: string[];
  delete_after: string | null;
  completed_at: string | null;
  date: string;
  time: string;
  status: string;
  deposit: number | null;
  duration: number | null;
  total_price: number | null;
};
type MonthData = { legacy?: boolean; rows: Entry[]; events: CalendarEvent[] };
let legacy = false;
let events: CalendarEvent[] = [];
const openEvent = initEvents((id, saved) => {
  const patch = (data: MonthData, key: string) => {
    data.events = data.events.filter((e) => e.id !== id);
    if (
      saved &&
      saved.start.slice(0, 7) <= key &&
      saved.end > key + "-01T00:00"
    ) {
      data.events.push(saved);
      data.events.sort(
        (a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end),
      );
    }
  };
  months.forEach(patch);
  if (saved) search.value = filter.value = "";
  const data = { rows, events };
  patch(data, loadedMonth);
  events = data.events;
  if (!loadedMonth || (saved && !events.includes(saved))) {
    cancelMonth();
    void load(saved?.start.slice(0, 10) ?? selected);
  } else {
    if (saved && saved.start.slice(0, 7) === loadedMonth)
      selected = saved.start.slice(0, 10);
    render();
  }
});
$("create-event").onclick = () => openEvent(selected);
let rows: Entry[] = [],
  selected = kst(),
  current: Detail | undefined,
  opening = 0,
  busy = false,
  dirty = false;
let urls: string[] = [];
function button(label: string, onClick: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = onClick;
  return b;
}
function selectDay(day: string) {
  selected = day;
  render();
}
function render() {
  const grid = $("grid"),
    list = $("entries");
  for (const id of ["create-event", "create", "add", "clear-month"])
    $(id).hidden = legacy;
  grid.replaceChildren();
  list.replaceChildren();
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
  const visible = events.filter(
    (e) =>
      (!filter.value || filter.value === e.kind) &&
      eventName(e).toLowerCase().includes(query),
  );
  for (const e of visible) {
    if (e.start.slice(0, 10) <= selected && e.end > selected + "T00:00")
      list.append(
        button(eventName(e) + " · " + eventRange(e), () =>
          openEvent(selected, e),
        ),
      );
  }
  const byDate = new Map<string, Entry[]>();
  for (const row of matches) {
    const group = byDate.get(row.date);
    if (group) group.push(row);
    else byDate.set(row.date, [row]);
  }
  const today = kst();
  let lanes = 0;
  for (let i = 0; i < Math.ceil((days + offset) / 7) * 7; i++) {
    const day = i - offset + 1,
      cell = document.createElement("div");
    const week = Math.floor(i / 7) + 1;
    if (i % 7 === 0) {
      lanes = 0;
      const dates = Array.from({ length: 7 }, (_, j) =>
        day + j < 1 || day + j > days
          ? ""
          : month.value + "-" + String(day + j).padStart(2, "0"),
      );
      for (const { event, first, last, lane } of weekBars(visible, dates)) {
        lanes = Math.max(lanes, lane + 1);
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
    cell.className = "day" + (date === selected ? " selected" : "");
    const number = button(String(day), () => selectDay(date));
    number.setAttribute("aria-label", date);
    if (date === today) number.className = "today";
    number.style.marginBottom = lanes * 1.5 + "rem";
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
      if (date === selected)
        list.append(
          button(
            [r.code, statusLabel(r.status), range, r.title]
              .filter(Boolean)
              .join(" · "),
            () => void openBooking(r.id),
          ),
        );
    }
  }
  if (legacy)
    for (const item of list.querySelectorAll("button")) item.disabled = true;
  $("date-title").textContent =
    selected + " · " + list.childElementCount + "건";
  if (!list.childElementCount) list.textContent = "표시할 일정이 없습니다.";
  $("notice").textContent =
    month.value +
    " · " +
    (matches.length + visible.length) +
    "건" +
    (legacy
      ? " · 예약 목록만 표시 중입니다. 서버 업데이트 후 새로고침해 주세요."
      : "");
}
let loadedMonth = "";
const months = monthCache<MonthData>();
async function fetchMonth(
  key: string,
  signal?: AbortSignal,
): Promise<MonthData> {
  const result = await request("month", { month: key, events: true }, signal);
  // Older calendar functions return bookings alone. Never cache an incomplete schedule.
  if (Array.isArray(result)) return { rows: result, events: [], legacy: true };
  if (!Array.isArray(result?.events) || !Array.isArray(result.rows))
    throw Error("캘린더 서버 업데이트가 필요합니다.");
  return result;
}
function eventRange(e: CalendarEvent) {
  return [e.start, e.end].map((t) => t.replace("T", " ")).join(" ~ ");
}
let pendingMonth: { key: string; controller: AbortController } | undefined;
function cancelMonth() {
  pendingMonth?.controller.abort();
  pendingMonth = undefined;
}
async function load(
  date: string,
  mode: "move" | "refresh" | "initial" = "move",
) {
  const key = date.slice(0, 7);
  opening++;
  if (selected.slice(0, 7) !== key) {
    retryPhotos.hidden = true;
    clearStatus.textContent = "";
  }
  selected = date;
  month.value = key;
  if (pendingMonth?.key === key) return;
  cancelMonth();
  if (mode === "refresh") months.drop(key);
  const cached = months.get(key);
  if (cached) {
    loadedMonth = key;
    legacy = false;
    ({ rows, events } = cached);
    render();
    return;
  }
  loadedMonth = "";
  events = [];
  rows = [];
  render();
  $("notice").textContent = "불러오는 중…";
  const controller = new AbortController();
  pendingMonth = { key, controller };
  const { signal } = controller;
  try {
    // Coalesce rapid arrow taps before a billable request leaves the browser.
    if (mode === "move") await new Promise((done) => setTimeout(done, 140));
    if (signal.aborted) return;
    const result = await fetchMonth(key, signal);
    if (!signal.aborted) {
      loadedMonth = key;
      legacy = !!result.legacy;
      if (!legacy) months.set(key, result);
      ({ rows, events } = result);
      render();
    }
  } catch (e) {
    if (!signal.aborted) $("notice").textContent = String(e);
  } finally {
    if (!signal.aborted) pendingMonth = undefined;
  }
}
window.addEventListener("pagehide", () => {
  months.clear();
  cancelMonth();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && !loadedMonth) void load(selected, "refresh");
});
const clearMonth = $<HTMLButtonElement>("clear-month"),
  retryPhotos = $<HTMLButtonElement>("retry-photos");
const clearStatus = $("clear-status");
async function clearSelectedMonth(retry = false) {
  const target = month.value;
  if (!target || busy) return;
  busy = true;
  clearMonth.disabled = retryPhotos.disabled = true;
  clearStatus.textContent = "대상 확인 중…";
  let clearing = false;
  try {
    const preview = await request("previewMonth", { month: target });
    if (month.value !== target) return;
    if (!preview.count && !preview.pending) {
      clearStatus.textContent = target + " 삭제할 데이터가 없습니다.";
      return;
    }
    let result;
    if (retry || !preview.count) {
      result = await request("retryPhotos", { month: target });
    } else {
      const answer = prompt(
        target +
          " 예약 " +
          preview.count +
          "건과 사진 " +
          (preview.photos + preview.pending) +
          "장을 영구 삭제합니다. 검색·필터와 관계없이 예약일 기준으로 고객 정보와 동의 기록, 타투를 삭제하고 완료 통계는 유지합니다. 복구할 수 없습니다.\n계속하려면 " +
          target +
          " 을 입력하세요.",
      );
      if (answer !== target) {
        clearStatus.textContent = "취소했습니다.";
        return;
      }
      clearStatus.textContent = "일정과 사진 삭제 중…";
      clearing = true;
      result = await request("clearMonth", {
        month: target,
        revision: preview.revision,
        confirm: answer,
      });
    }
    if (month.value === target) {
      retryPhotos.hidden = !result.pending;
      clearStatus.textContent =
        target +
        (result.pending
          ? " 사진 " +
            result.pending +
            "장 삭제 대기 중입니다. 다시 시도해 주세요."
          : " 삭제 완료");
    }
  } catch (e) {
    clearStatus.textContent = String(e) + " 목록을 다시 확인해 주세요.";
  } finally {
    busy = false;
    clearMonth.disabled = retryPhotos.disabled = false;
    if (clearing) {
      months.drop(target);
      if (pendingMonth?.key === target) cancelMonth();
      if (month.value === target) await load(selected, "refresh");
    }
  }
}
clearMonth.onclick = () => void clearSelectedMonth();
retryPhotos.onclick = () => void clearSelectedMonth(true);
function shift(step: number) {
  const [y, m] = selected.split("-").map(Number);
  void load(new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 10));
}
$("prev").onclick = () => shift(-1);
$("next").onclick = () => shift(1);
$("today").onclick = () => void load(kst());
$("refresh").onclick = () => void load(selected, "refresh");
month.onchange = () => {
  if (month.value) void load(month.value + "-01");
  else month.value = selected.slice(0, 7);
};
search.oninput = filter.onchange = render;
$("add").onclick = $("create").onclick = () => void openBooking();
function formatAmount(input: HTMLInputElement) {
  const raw = input.value.replaceAll(",", "");
  const usd = field("currency").value === "USD";
  const valid = (usd ? /^\d+(\.\d{0,2})?$/ : /^\d+$/).test(raw);
  input.setCustomValidity(
    !input.value || valid
      ? ""
      : usd
        ? "달러는 소수점 둘째 자리까지 입력해 주세요."
        : "원화는 0 이상의 정수로 입력해 주세요.",
  );
  if (!valid) return;
  const [integer, fraction] = raw.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const formatted = fraction === undefined ? grouped : grouped + "." + fraction;
  if (formatted === input.value) return;
  const before = input.value
    .slice(0, input.selectionStart ?? input.value.length)
    .replaceAll(",", "").length;
  let cursor = 0;
  for (let count = 0; count < before; cursor++) {
    if (formatted[cursor] !== ",") count++;
  }
  input.value = formatted;
  input.setSelectionRange(cursor, cursor);
}
function readValue(input: HTMLInputElement | HTMLSelectElement) {
  const value = input.value.trim();
  return (
    (input.hasAttribute("data-amount") ? value.replaceAll(",", "") : value) ||
    null
  );
}
function syncPrices(source?: HTMLInputElement) {
  const total = field("total_price");
  const prices = Array.from(
    form.querySelectorAll<HTMLInputElement>('[name="actual_price"]'),
  );
  if (source === total) {
    if (prices.length === 1 && total.validity.valid) {
      prices[0].value = total.value;
      formatAmount(prices[0]);
    }
    return;
  }
  if (source && source.name !== "actual_price") return;
  if (prices.some((input) => !input.validity.valid)) return;
  // Sum in cents so decimal USD amounts don't introduce rounding artifacts.
  const cents = prices.reduce(
    (sum, input) => sum + Math.round(Number(readValue(input)) * 100),
    0,
  );
  total.value = prices.some((input) => input.value) ? String(cents / 100) : "";
  formatAmount(total);
}
function amounts() {
  const usd = field("currency").value === "USD";
  for (const label of form.querySelectorAll("[data-unit]"))
    label.textContent = usd ? "USD" : "원";
  for (const input of form.querySelectorAll<HTMLInputElement>(
    "[data-amount]",
  )) {
    formatAmount(input);
    input.oninput = () => {
      formatAmount(input);
      syncPrices(input);
    };
    input.inputMode = usd ? "decimal" : "numeric";
  }
}
field("currency").onchange = amounts;
function work(values: Values = {}) {
  const node = $<HTMLTemplateElement>(
    "work",
  ).content.firstElementChild!.cloneNode(true) as HTMLElement;
  node.dataset.id = String(values.id ?? "");
  const style = node.querySelector("select")!;
  const savedStyle = String(values.style ?? "");
  if (
    savedStyle &&
    !Array.from(style.options).some((o) => o.value === savedStyle)
  )
    style.add(new Option(savedStyle + " (기존)", savedStyle));
  style.value = savedStyle;
  for (const input of node.querySelectorAll("input"))
    input.value = String(
      values[input.name === "duration_work" ? "duration" : input.name] ?? "",
    );
  node.querySelector("button")!.onclick = () => {
    node.remove();
    syncPrices();
    markDirty();
    updateButtons();
  };
  $("tattoos").append(node);
  updateButtons();
}
function updateButtons() {
  for (const b of $("tattoos").querySelectorAll("button"))
    b.hidden = $("tattoos").childElementCount === 1;
}
$("more").onclick = () => {
  work();
  amounts();
  markDirty();
};
let pending: File[] = [];
files.onchange = () => {
  for (const file of Array.from(files.files ?? [])) {
    pending.push(file);
    const node = document.createElement("div"),
      img = document.createElement("img");
    const url = URL.createObjectURL(file);
    urls.push(url);
    img.src = url;
    img.alt = file.name;
    node.append(
      img,
      button("선택 해제", () => {
        pending = pending.filter((f) => f !== file);
        URL.revokeObjectURL(url);
        node.remove();
      }),
    );
    $("pending-photos").append(node);
  }
  files.value = "";
  markDirty();
};
function release() {
  pending = [];
  $("pending-photos").replaceChildren();
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  $("photos").replaceChildren();
}
function showPhoto(image: string, id: string, seq: number) {
  const wrapper = document.createElement("div");
  $("photos").append(wrapper);
  const view = button("사진 보기", async () => {
    view.disabled = true;
    try {
      const blob = await request("image", { id, image });
      if (seq !== opening) return;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      const img = document.createElement("img");
      img.src = url;
      img.alt = "참고 사진 확대";
      link.append(img);
      view.replaceWith(link);
    } catch (e) {
      view.disabled = false;
      if (seq === opening) $("feedback").textContent = String(e);
    }
  });
  wrapper.append(
    view,
    button("사진 삭제", async () => {
      if (busy) return;
      busy = true;
      try {
        await request("detach", { id, image });
        wrapper.remove();
      } catch (e) {
        $("feedback").textContent = String(e);
      } finally {
        busy = false;
      }
    }),
  );
}
const basic = [
  "title",
  "date",
  "status",
  "currency",
  "duration",
  "deposit",
  "total_price",
] as const;
const customer = [
  "name",
  "birth_date",
  "health_status",
  "health_detail",
  "customer_request",
  "private_memo",
  "tattoo_experience",
];
const consents = [
  "adult_confirmed",
  "personal_consent",
  "health_consent",
  "guide_confirmed",
  "photo_consent",
  "consent_date",
  "consent_version",
];
const start = field("startTime");
const finish = field("endTime");
const normalizeTime = (value: string) =>
  value.replace(/^(\d{2})(\d{2})$/, "$1:$2");
const startTime = () => normalizeTime(start.value);
function mins(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
function clock(minutes: number) {
  return [Math.floor(minutes / 60) % 24, minutes % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function rangeText(r: Pick<Entry, "status" | "time" | "minutes">) {
  if (!r.minutes) return r.time;
  const end = mins(r.time) + r.minutes;
  return r.time + "~" + (end >= 1440 ? "다음날 " : "") + clock(end);
}
function syncEnd() {
  if (!start.value || !start.validity.valid) return;
  const duration = Number(field("duration").value);
  const end = mins(startTime()) + duration;
  finish.value = duration > 0 ? clock(end) : "";
  $("next-day").textContent = duration > 0 && end >= 1440 ? "다음날 종료" : "";
}
function syncDuration() {
  if (!finish.validity.valid || !start.value || !start.validity.valid) return;
  const diff = mins(normalizeTime(finish.value)) - mins(startTime());
  field("duration").value = finish.value
    ? String(diff > 0 ? diff : 1440 + diff)
    : "";
  $("next-day").textContent = finish.value && diff <= 0 ? "다음날 종료" : "";
}
const warning = $("overlap");
const inactive = (status: string) =>
  status === "CANCELLED" || status === "NO_SHOW";
const atMinute = (date: string, time: string) =>
  Date.parse(date) / 60000 + mins(time);
let overlapTimer = 0;
const checking = new Set<string>();
function showOverlap() {
  clearTimeout(overlapTimer);
  warning.textContent = "";
  const date = field("date").value;
  if (
    !date ||
    inactive(field("status").value) ||
    !start.value ||
    !start.validity.valid ||
    !finish.validity.valid
  )
    return;
  const from = atMinute(date, startTime());
  const until = from + Math.max(1, Number(field("duration").value));
  if (!Number.isFinite(new Date(until * 60000).getTime())) return;
  const monthAt = (minute: number) =>
    new Date(minute * 60000).toISOString().slice(0, 7);
  const keys = new Set([
    monthAt(from),
    monthAt(from - 1440),
    monthAt(until - 1),
  ]);
  const conflicts = [];
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const key of keys) {
    const list = key === loadedMonth ? { rows, events } : months.get(key);
    if (!list && !checking.has(key)) missing.push(key);
    for (const event of list?.events ?? []) {
      if (event.kind !== "HOLIDAY" || seen.has(event.id)) continue;
      seen.add(event.id);
      if (
        Date.parse(event.start + "Z") / 60000 < until &&
        Date.parse(event.end + "Z") / 60000 > from
      )
        conflicts.push(eventName(event) + " · " + eventRange(event));
    }
    for (const r of list?.rows ?? []) {
      if (r.id === current?.id || inactive(r.status)) continue;
      const other = atMinute(r.date, r.time);
      if (other < until && from < other + Math.max(1, r.minutes ?? 0))
        conflicts.push(
          [r.date, rangeText(r), r.title, statusLabel(r.status)]
            .filter(Boolean)
            .join(" · "),
        );
    }
  }
  if (conflicts.length)
    warning.textContent = conflicts.join(" / ") + " 일정과 겹칩니다.";
  if (missing.length) {
    const seq = opening;
    overlapTimer = window.setTimeout(async () => {
      if (seq !== opening || busy) return;
      missing.forEach((key) => checking.add(key));
      try {
        await Promise.all(
          missing.map(async (key) => {
            const entries = await fetchMonth(key);
            if (entries.legacy) throw Error("일정 조회 불가");
            if (seq === opening && !busy) months.set(key, entries);
          }),
        );
        if (seq === opening && !busy) showOverlap();
      } catch {
        // Saving remains available when another month's schedule is offline.
      } finally {
        missing.forEach((key) => checking.delete(key));
      }
    }, 300);
  }
}
for (const control of [
  start,
  finish,
  field("status"),
  field("date"),
  field("duration"),
]) {
  control.addEventListener("input", showOverlap);
  control.addEventListener("change", showOverlap);
}
start.oninput = field("duration").oninput = syncEnd;
finish.oninput = syncDuration;
for (const input of [start, finish]) {
  input.onblur = () => {
    if (input.validity.valid) input.value = normalizeTime(input.value);
  };
  input.onfocus = () => input.select();
}
async function openBooking(id?: string) {
  if (busy) return;
  const seq = ++opening;
  try {
    const data: Detail | undefined = id
      ? await request("detail", { id, singleDuration: true })
      : undefined;
    if (seq !== opening) return;
    resetPaste();
    current = data;
    form.reset();
    release();
    dirty = false;
    $("title").textContent = data ? "예약 " + data.booking_code : "예약 추가";
    $("feedback").textContent = "";
    $("tattoos").replaceChildren();
    $<HTMLFieldSetElement>("fields").disabled = !!data?.locked;
    $<HTMLDetailsElement>("consents").open = !data;
    $("remove").hidden = !data || data.locked;
    $("remove-option").hidden = data?.status !== "COMPLETED" || data.locked;
    places.show(data ?? { country: "KR", city: "서울" });
    $("save").hidden = !!data?.locked;
    $("complete").hidden = !!data?.locked || data?.status === "COMPLETED";
    field("date").value = selected;
    start.value = data?.time ?? "13:00";
    field("status").value = "CONFIRMED";
    birth.setCustomValidity("");
    $("retention").textContent = data?.locked
      ? "보관 기한이 지난 예약입니다."
      : data?.delete_after
        ? "개인정보 삭제 예정일 " +
          new Date(data.delete_after).toLocaleDateString("ko-KR", {
            timeZone: "Asia/Seoul",
          })
        : "";
    if (data) {
      for (const key of basic) field(key).value = String(data[key] ?? "");
      for (const [key, value] of Object.entries({
        ...data.customer,
        ...data.consent,
      })) {
        if (!customer.includes(key) && !consents.includes(key)) continue;
        if (field(key).type === "checkbox") field(key).checked = value === true;
        else field(key).value = String(value ?? "");
      }
      birth.value = birth.value.replaceAll("-", "");
      data.images.forEach((image) => showPhoto(image, data.id, seq));
    } else {
      field("consent_date").value = kst();
      selectConsents();
    }
    if (data?.tattoos.length) data.tattoos.forEach(work);
    else work();
    $("paste-toggle").hidden = !!current?.locked;
    syncEnd();
    amounts();
    calendarScroll = window.scrollY;
    history.pushState({ ...history.state, bookingEditor: true }, "");
    dialog.showModal();
    resizeFields();
    showOverlap();
    dialog.scrollTop = 0;
  } catch (e) {
    if (seq === opening) $("notice").textContent = String(e);
  }
}
const pasteText = $<HTMLTextAreaElement>("paste-text");
function resizeFields() {
  dialog.querySelectorAll("textarea").forEach(resizeText);
}
dialog.addEventListener("input", (event) => {
  if (event.target instanceof HTMLTextAreaElement) resizeText(event.target);
});
let lastWidth = 0;
new ResizeObserver(() => {
  if (dialog.clientWidth !== lastWidth) {
    lastWidth = dialog.clientWidth;
    resizeFields();
  }
}).observe(dialog);
function resetPaste() {
  $("paste-panel").hidden = true;
  $("paste-toggle").setAttribute("aria-expanded", "false");
  pasteText.value = "";
  $("paste-status").textContent = "";
}
$("paste-toggle").onclick = () => {
  if (!$("paste-panel").hidden) return resetPaste();
  $("paste-status").textContent = "";
  $("paste-panel").hidden = false;
  $("paste-toggle").setAttribute("aria-expanded", "true");
  resizeText(pasteText);
  pasteText.focus();
};
$("paste-apply").onclick = () => {
  if (busy || current?.locked) return;
  try {
    const parsed = parseBooking(pasteText.value);
    const existing = Array.from(
      $("tattoos").querySelectorAll<HTMLElement>(".work"),
    );
    if (existing.length > parsed.tattoos.length)
      throw Error(
        "기존 타투가 양식보다 많아요. 남길 항목을 확인한 뒤 다시 시도해 주세요.",
      );
    for (const [key, value] of Object.entries(parsed.fields))
      field(key).value = value;
    birth.setCustomValidity("");
    for (const [key, value] of Object.entries(parsed.checks))
      field(key).checked = value;
    $("tattoos").replaceChildren();
    parsed.tattoos.forEach((item, i) => {
      const row = existing[i];
      work({
        ...item,
        id: row?.dataset.id ?? "",
        actual_price:
          row?.querySelector<HTMLInputElement>('[name="actual_price"]')
            ?.value ?? "",
        duration:
          row?.querySelector<HTMLInputElement>('[name="duration_work"]')
            ?.value ?? "",
      });
    });
    amounts();
    markDirty();
    resetPaste();
    resizeFields();
    $("paste-status").textContent = [
      "타투 " +
        parsed.tattoos.length +
        "개를 포함해 입력했어요. 저장 전 확인해 주세요.",
      ...parsed.warnings,
    ].join(" ");
    dialog.scrollTop = 0;
  } catch (error) {
    $("paste-status").textContent =
      error instanceof Error ? error.message : "양식을 확인해 주세요.";
  }
};
function selectConsents() {
  for (const box of $("consents").querySelectorAll<HTMLInputElement>(
    'input[type="checkbox"]',
  )) {
    box.checked = true;
  }
}
$("select-consents").onclick = () => {
  selectConsents();
  markDirty();
};
const receiptButton = $<HTMLButtonElement>("make-receipt");
function markDirty() {
  dirty = true;
}
form.oninput = (event) => {
  if (event.target !== $("remove-stats")) markDirty();
};
let calendarScroll = 0;
function close(fromHistory = false) {
  if (!dialog.open) return;
  if (busy) {
    if (fromHistory)
      history.pushState({ ...history.state, bookingEditor: true }, "");
    return;
  }
  opening++;
  resetPaste();
  dialog.close();
  form.reset();
  release();
  current = undefined;
  if (!fromHistory && history.state?.bookingEditor) history.back();
  window.scrollTo(0, calendarScroll);
}
window.addEventListener("popstate", (event) => {
  if (dialog.open) close(true);
  else if (event.state?.bookingEditor) history.replaceState(null, "");
});
dialog.oncancel = (e) => {
  e.preventDefault();
  close();
};
$("close").onclick = () => close();
function values(keys: readonly string[]) {
  return Object.fromEntries(
    keys.map((k) => [
      k,
      field(k).type === "checkbox" ? field(k).checked : readValue(field(k)),
    ]),
  );
}
function receiptUrl(
  code: string,
  date: string,
  time: string,
  total: number | null,
) {
  const hash = new URLSearchParams({
    code,
    date: date.replaceAll("-", "/") + ", " + time,
    price: total == null ? "" : total.toLocaleString("en-US"),
  });
  return new URL("../receipt/#" + hash, location.href).href;
}
async function updateMonth(entry: Entry) {
  search.value = filter.value = "";
  if (loadedMonth !== entry.date.slice(0, 7)) {
    months.drop(loadedMonth);
    cancelMonth();
    return load(entry.date, "refresh");
  }
  selected = entry.date;
  rows = rows.filter((r) => r.id !== entry.id);
  rows.push(entry);
  rows.sort(
    (a, b) => a.time.localeCompare(b.time) || a.code.localeCompare(b.code),
  );
  months.update(loadedMonth, { rows, events });
  render();
}
function lock(value: boolean) {
  busy = value;
  form.inert = value;
}
const birth = field("birth_date");
birth.oninput = () => birth.setCustomValidity("");
form.onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  const dob = birth.value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  if (
    dob &&
    (!isFinite(Date.parse(dob)) ||
      dob.startsWith("0000") ||
      new Date(dob).toISOString().slice(0, 10) !== dob ||
      dob > kst())
  ) {
    birth.setCustomValidity(
      "실제 생년월일을 8자리로 입력해 주세요. 예: 20000207",
    );
    birth.reportValidity();
    return;
  }
  const makeReceipt = e.submitter === receiptButton;
  const fallback = $<HTMLAnchorElement>("receipt-fallback");
  fallback.hidden = true;
  const tab = makeReceipt ? window.open("about:blank", "_blank") : null;
  if (tab) {
    tab.opener = null;
    tab.document.body.textContent = "예약확인서 준비 중…";
  }
  function sendReceipt(url: string) {
    if (tab && !tab.closed) tab.location.replace(url);
    else {
      fallback.href = url;
      fallback.hidden = false;
    }
  }
  if (makeReceipt && current && !dirty) {
    sendReceipt(
      receiptUrl(
        current.booking_code,
        current.date,
        current.time,
        current.total_price,
      ),
    );
    if (!tab) close();
    return;
  }
  const date = field("date").value || selected;
  const tattoos = Array.from(
    $("tattoos").querySelectorAll<HTMLElement>(".work"),
    (node) => ({
      id: node.dataset.id || null,
      ...Object.fromEntries(
        Array.from(
          node.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
            "input, select",
          ),
          (input) => [
            input.name === "duration_work" ? "duration" : input.name,
            readValue(input),
          ],
        ),
      ),
    }),
  );
  const time = startTime();
  const base = {
    id: current?.id,
    updated_at: current?.updated_at,
    scheduled_at: date + "T" + time + "+09:00",
  };
  const payload = {
    ...base,
    ...values(basic),
    ...values(["country", "city"]),
    customer: { ...values(customer), birth_date: dob || null },
    consent: values(consents),
    tattoos: tattoos.filter((t) =>
      Object.entries(t).some(([key, value]) => key !== "id" && value != null),
    ),
  };
  lock(true);
  $("feedback").textContent = "저장 중…";
  try {
    const saved: Entry & { total_price: number | null; currency: Currency } =
      await request("save", payload);
    const progress = (count: number) => {
      $("feedback").textContent =
        "사진 업로드 " + count + " / " + pending.length;
    };
    if (pending.length) progress(0);
    const failed = await uploadPhotos(saved.id, pending, progress);
    dirty = false;
    lock(false);
    close();
    await updateMonth(saved);
    if (failed.length) {
      tab?.close();
      await openBooking(saved.id);
      $("feedback").textContent =
        "예약은 저장됐지만 다음 사진은 다시 선택해 주세요. " +
        failed.map((file) => file.name).join(", ");
    } else if (makeReceipt) {
      sendReceipt(
        receiptUrl(saved.code, saved.date, saved.time, saved.total_price),
      );
    }
  } catch (e) {
    tab?.close();
    $("feedback").textContent = String(e);
  } finally {
    lock(false);
  }
};
$("complete").onclick = () => {
  if (form.reportValidity()) {
    field("status").value = "COMPLETED";
    markDirty();
    form.requestSubmit();
  }
};
$("remove").onclick = async () => {
  const remove_stats =
    current?.status === "COMPLETED" &&
    $<HTMLInputElement>("remove-stats").checked;
  if (!current || busy) return;
  lock(true);
  try {
    $("feedback").textContent = "예약과 첨부 사진 삭제 중…";
    const { id, updated_at } = current;
    const { pending: remaining } = await request("delete", {
      id,
      updated_at,
      remove_stats,
    });
    rows = rows.filter((row) => row.id !== id);
    months.update(loadedMonth, { rows, events });
    dirty = false;
    lock(false);
    close();
    render();
    if (remaining) {
      retryPhotos.hidden = false;
      clearStatus.textContent =
        "예약은 삭제됐고 사진 " +
        remaining +
        "장 삭제가 남았습니다. 다시 시도해 주세요.";
    }
  } catch (e) {
    $("feedback").textContent = String(e);
  } finally {
    lock(false);
  }
};
void load(selected, "initial").finally(() => finishQuery());
