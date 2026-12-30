import { resizeText } from "./resize-text";
import { initEvents } from "./calendar-events";
import { button, calendarView } from "./calendar-render";
import { initPrices, readValue } from "./calendar-price";
import {
  patchMonth,
  type Change,
  type Entry,
  type MonthData,
} from "./calendar-data";
import {
  mins,
  clock,
  atMinute,
  inactive,
  overlapChecker,
  overlapLabel,
} from "./calendar-overlap";
import { parseBooking } from "./booking-parser";
import { uploadPhotos } from "./calendar-upload";
import { finishQuery } from "./auth";
import { monthCache } from "./month-cache";
import { initPlace, type Place } from "./work-location";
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
let active: MonthData = { rows: [], events: [] };
function applyChange(change: Change) {
  months.forEach((data, key) => {
    if (data !== active) patchMonth(data, key, change);
  });
  if (loadedMonth) patchMonth(active, loadedMonth, change);
}
const openEvent = initEvents((id, saved) => {
  applyChange({ kind: "event", id, saved });
  if (saved) search.value = filter.value = "";
  if (!loadedMonth || (saved && !active.events.includes(saved))) {
    cancelMonth();
    void load(saved?.start.slice(0, 10) ?? selected);
  } else {
    if (saved && saved.start.slice(0, 7) === loadedMonth)
      selected = saved.start.slice(0, 10);
    render();
  }
});
$("create-event").onclick = () => openEvent(selected);
let selected = kst(),
  current: Detail | undefined,
  opening = 0,
  busy = false,
  dirty = false;
let urls: string[] = [];
const draw = calendarView(
  month,
  search,
  filter,
  statusLabel,
  (date) => {
    selected = date;
  },
  openBooking,
  openEvent,
);
function render() {
  draw(active, selected);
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
  cancelDetail();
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
    active = cached;
    render();
    return;
  }
  loadedMonth = "";
  active = { rows: [], events: [] };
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
      if (!result.legacy) months.set(key, result);
      active = result;
      render();
    }
  } catch (e) {
    if (!signal.aborted) $("notice").textContent = String(e);
  } finally {
    if (!signal.aborted) pendingMonth = undefined;
  }
}
window.addEventListener("pagehide", () => {
  cancelDetail();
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
      const removeCarry = (data: MonthData) => {
        if (data.carry)
          data.carry = data.carry.filter((r) => r.date.slice(0, 7) !== target);
      };
      months.forEach(removeCarry);
      removeCarry(active);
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
const { syncPrices, amounts } = initPrices(form, field);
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
  return node;
}
function updateButtons() {
  for (const b of $("tattoos").querySelectorAll("button"))
    b.hidden = $("tattoos").childElementCount === 1;
}
$("more").onclick = () => {
  const node = work();
  updateButtons();
  amounts(node);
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
const checkOverlap = overlapChecker(
  (key) => (key === loadedMonth ? active : months.get(key)),
  async (start, end, signal) => {
    const result = await request(
      "month",
      {
        month: start.slice(0, 7),
        events: true,
        windowStart: start,
        windowEnd: end,
      },
      signal,
    );
    if (!Array.isArray(result.slots)) throw Error("일정 조회 불가");
    return result.slots;
  },
  (slots) => {
    warning.textContent = slots.length
      ? slots.map((s) => overlapLabel(s, statusLabel)).join(" / ") +
        " 일정과 겹칩니다."
      : "";
  },
  () => {
    warning.textContent = "일정 중복을 확인하지 못했습니다.";
  },
);
function showOverlap() {
  const date = field("date").value;
  if (
    !date ||
    inactive(field("status").value) ||
    !start.value ||
    !start.validity.valid ||
    !finish.validity.valid
  ) {
    checkOverlap.clear();
    return;
  }
  const from = atMinute(date, startTime());
  const until = from + Math.max(1, Number(field("duration").value));
  if (!Number.isFinite(new Date(until * 60000).getTime()))
    return checkOverlap.clear();
  checkOverlap.check(from, until, current?.id);
}
start.oninput = field("duration").oninput = syncEnd;
finish.oninput = syncDuration;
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
for (const input of [start, finish]) {
  input.onblur = () => {
    if (input.validity.valid) input.value = normalizeTime(input.value);
  };
  input.onfocus = () => input.select();
}
let pendingDetail: { id: string; controller: AbortController } | undefined;
function cancelDetail() {
  pendingDetail?.controller.abort();
  pendingDetail = undefined;
}
async function openBooking(id?: string) {
  if (busy || (id && pendingDetail?.id === id)) return;
  cancelDetail();
  if (id) pendingDetail = { id, controller: new AbortController() };
  const seq = ++opening;
  try {
    const data: Detail | undefined = id
      ? await request(
          "detail",
          { id, singleDuration: true },
          pendingDetail?.controller.signal,
        )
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
    updateButtons();
    amounts();
    calendarScroll = window.scrollY;
    history.pushState({ ...history.state, bookingEditor: true }, "");
    dialog.showModal();
    resizeFields();
    showOverlap();
    dialog.scrollTop = 0;
  } catch (e) {
    if (seq === opening) $("notice").textContent = String(e);
  } finally {
    if (seq === opening) pendingDetail = undefined;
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
    updateButtons();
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
  checkOverlap.clear();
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
  applyChange({ kind: "booking", id: entry.id, saved: entry });
  if (loadedMonth !== entry.date.slice(0, 7)) return load(entry.date);
  selected = entry.date;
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
    applyChange({ kind: "booking", id });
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
