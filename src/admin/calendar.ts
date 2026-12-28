import { uploadPhotos } from "./calendar-upload";
import { initPlace, placeName, type Place } from "./work-location";
import { kst, request, money, type Currency } from "./calendar-api";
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
  Array.from(filter.options).find((o) => o.value === value)?.text ?? value;
const places = initPlace();
type Entry = Place & {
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
let rows: Entry[] = [],
  selected = kst(),
  current: Detail | undefined,
  sequence = 0,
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
  $("agenda").scrollIntoView({ block: "nearest" });
}
function render() {
  const grid = $("grid"),
    list = $("entries");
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
      (r.code + " " + (r.name || "")).toLowerCase().includes(query),
  );
  const byDate = new Map<string, Entry[]>();
  for (const row of matches) {
    const group = byDate.get(row.date);
    if (group) group.push(row);
    else byDate.set(row.date, [row]);
  }
  const today = kst();
  for (let i = 0; i < Math.ceil((days + offset) / 7) * 7; i++) {
    const day = i - offset + 1,
      cell = document.createElement("div");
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
    cell.append(number);
    cell.onclick = (e) => {
      if (e.target === cell) selectDay(date);
    };
    for (const r of byDate.get(date) ?? []) {
      const title = [
        r.time,
        r.name || r.code,
        r.name ? r.code : "",
        statusLabel(r.status),
        placeName(r),
        r.minutes ? r.minutes + "분" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const block = button(r.time, () => {
        selected = date;
        render();
        void openBooking(r.id);
      });
      block.className = "block";
      block.dataset.status = r.status;
      block.title = title;
      block.setAttribute("aria-label", title);
      const name = document.createElement("span");
      name.textContent = (r.name || r.code) + " · " + statusLabel(r.status);
      block.append(name);
      cell.append(block);
      if (date === selected)
        list.append(button(title, () => void openBooking(r.id)));
    }
  }
  $("date-title").textContent =
    selected + " · " + list.childElementCount + "건";
  if (!list.childElementCount) list.textContent = "표시할 예약이 없습니다.";
  $("notice").textContent = month.value + " · " + matches.length + "건";
}
let loadedMonth = "";
async function load(date: string) {
  loadedMonth = "";
  const seq = ++sequence;
  opening++;
  if (selected.slice(0, 7) !== date.slice(0, 7)) {
    retryPhotos.hidden = true;
    clearStatus.textContent = "";
  }
  selected = date;
  month.value = date.slice(0, 7);
  rows = [];
  render();
  $("notice").textContent = "불러오는 중…";
  try {
    const result = await request("month", {
      month: month.value,
    });
    if (seq === sequence) {
      loadedMonth = month.value;
      rows = result;
      render();
    }
  } catch (e) {
    if (seq === sequence) $("notice").textContent = String(e);
  }
}
const clearMonth = $<HTMLButtonElement>("clear-month"),
  retryPhotos = $<HTMLButtonElement>("retry-photos");
const clearStatus = $("clear-status");
async function clearSelectedMonth(retry = false) {
  const target = month.value;
  if (!target || busy) return;
  busy = true;
  clearMonth.disabled = retryPhotos.disabled = true;
  clearStatus.textContent = "대상 확인 중…";
  try {
    const preview = await request("previewMonth", { month: target });
    if (month.value !== target) return;
    if (!preview.count && !preview.pending) {
      clearStatus.textContent = target + " 삭제할 데이터가 없습니다.";
      return;
    }
    let result;
    if (retry || !preview.count) {
      if (
        !confirm(
          target +
            " 삭제 대기 사진 " +
            preview.pending +
            "장을 다시 삭제할까요?",
        )
      ) {
        clearStatus.textContent = "취소했습니다.";
        return;
      }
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
    if (month.value === target) await load(selected);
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
$("refresh").onclick = () => void load(selected);
month.onchange = () => {
  if (month.value) void load(month.value + "-01");
  else month.value = selected.slice(0, 7);
};
search.oninput = filter.onchange = render;
$("add").onclick = $("create").onclick = () => void openBooking();
function amounts() {
  const usd = field("currency").value === "USD";
  for (const label of form.querySelectorAll("[data-unit]"))
    label.textContent = usd ? "USD" : "원";
  for (const input of form.querySelectorAll<HTMLInputElement>(
    '[name="deposit"],[name="total_price"],[name="actual_price"]',
  )) {
    input.step = usd ? "0.01" : "1";
    input.inputMode = usd ? "decimal" : "numeric";
  }
}
field("currency").onchange = amounts;
function work(values: Values = {}) {
  const node = $<HTMLTemplateElement>(
    "work",
  ).content.firstElementChild!.cloneNode(true) as HTMLElement;
  node.dataset.id = String(values.id ?? "");
  for (const input of node.querySelectorAll("input"))
    input.value = String(
      values[input.name === "duration_work" ? "duration" : input.name] ?? "",
    );
  node.querySelector("button")!.onclick = () => {
    node.remove();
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
      if (busy || !confirm("이 사진을 R2에서 바로 삭제할까요?")) return;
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
  "date",
  "time",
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
async function openBooking(id?: string) {
  if (busy) return;
  const seq = ++opening;
  try {
    const data: Detail | undefined = id
      ? await request("detail", { id, singleDuration: true })
      : undefined;
    if (seq !== opening) return;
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
    receiptButton.textContent = data
      ? "예약확인서 만들기"
      : "저장 후 예약확인서 만들기";
    $("save").hidden = !!data?.locked;
    $("complete").hidden = !!data?.locked || data?.status === "COMPLETED";
    field("date").value = selected;
    field("time").value = "13:00";
    field("status").value = "CONFIRMED";
    field("birth_date").max = kst();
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
      data.images.forEach((image) => showPhoto(image, data.id, seq));
    }
    if (data?.tattoos.length) data.tattoos.forEach(work);
    else work();
    amounts();
    calendarScroll = window.scrollY;
    history.pushState({ ...history.state, bookingEditor: true }, "");
    dialog.showModal();
    dialog.scrollTop = 0;
  } catch (e) {
    if (seq === opening) $("notice").textContent = String(e);
  }
}
$("select-consents").onclick = () => {
  for (const box of $("consents").querySelectorAll<HTMLInputElement>(
    'input[type="checkbox"]',
  )) {
    if (!box.checked) {
      box.checked = true;
      markDirty();
    }
  }
};
const receiptButton = $<HTMLButtonElement>("make-receipt");
function markDirty() {
  dirty = true;
  receiptButton.textContent = "저장 후 예약확인서 만들기";
}
form.oninput = (event) => {
  if (event.target !== $("remove-stats")) markDirty();
};
let calendarScroll = 0;
function close(fromHistory = false) {
  if (!dialog.open) return;
  if (busy || (dirty && !confirm("저장하지 않은 변경사항을 버릴까요?"))) {
    if (fromHistory)
      history.pushState({ ...history.state, bookingEditor: true }, "");
    return;
  }
  opening++;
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
      field(k).type === "checkbox"
        ? field(k).checked
        : field(k).value.trim() || null,
    ]),
  );
}
function receiptUrl(
  code: string,
  date: string,
  time: string,
  total: number | null,
  currency: Currency,
) {
  const hash = new URLSearchParams({
    code,
    date: date.replaceAll("-", "/") + ", " + time,
    price: total == null ? "" : money(total, currency),
  });
  return new URL("../receipt/#" + hash, location.href).href;
}
async function updateMonth(entry: Entry) {
  search.value = filter.value = "";
  if (loadedMonth !== entry.date.slice(0, 7)) return load(entry.date);
  selected = entry.date;
  rows = rows.filter((r) => r.id !== entry.id);
  rows.push(entry);
  rows.sort(
    (a, b) => a.time.localeCompare(b.time) || a.code.localeCompare(b.code),
  );
  render();
}
function lock(value: boolean) {
  busy = value;
  form.inert = value;
}
form.onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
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
        current.currency,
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
        Array.from(node.querySelectorAll("input"), (input) => [
          input.name === "duration_work" ? "duration" : input.name,
          input.value.trim() || null,
        ]),
      ),
    }),
  );
  const payload = {
    id: current?.id,
    updated_at: current?.updated_at,
    ...values(basic),
    ...values(["country", "city"]),
    scheduled_at: date + "T" + (field("time").value || "13:00") + "+09:00",
    customer: values(customer),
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
        receiptUrl(
          saved.code,
          saved.date,
          saved.time,
          saved.total_price,
          saved.currency,
        ),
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
  if (
    form.reportValidity() &&
    confirm("지금 작업 완료로 기록하고 통계에 반영할까요?")
  ) {
    field("status").value = "COMPLETED";
    markDirty();
    form.requestSubmit();
  }
};
$("remove").onclick = async () => {
  const remove_stats =
    current?.status === "COMPLETED" &&
    $<HTMLInputElement>("remove-stats").checked;
  if (
    !current ||
    busy ||
    !confirm(
      remove_stats
        ? "예약과 첨부 사진, 완료 통계까지 영구 삭제할까요?"
        : "예약과 첨부 사진을 삭제할까요? 완료 통계는 유지합니다.",
    )
  )
    return;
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
void load(selected);
