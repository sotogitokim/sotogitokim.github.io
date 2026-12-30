import { resizeText } from "./resize-text";
import { request } from "./calendar-api";
import { initPlace, placeName, type Place } from "./work-location";

export type CalendarEvent = Place & {
  id: string;
  updated_at: string;
  kind: "GUEST_WORK" | "HOLIDAY";
  title: string | null;
  memo: string | null;
  start: string;
  end: string;
};
export const eventName = (e: CalendarEvent) =>
  e.kind === "GUEST_WORK"
    ? "게스트워크 · " + placeName(e)
    : ["휴일", e.title].filter(Boolean).join(" · ");

export function initEvents(
  refresh: (id: string, saved?: CalendarEvent) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#event-dialog")!;
  const form = document.querySelector<HTMLFormElement>("#event-form")!;
  const field = (name: string) =>
    form.elements.namedItem(name) as HTMLInputElement;
  const place = initPlace("event-");
  const group = form.querySelector<HTMLFieldSetElement>("#event-place")!;
  const remove = form.querySelector<HTMLButtonElement>("#event-delete")!;
  const message = form.querySelector("#event-error")!;
  const memo = form.querySelector<HTMLTextAreaElement>('[name="memo"]')!;
  memo.oninput = () => resizeText(memo);
  let width = 0;
  new ResizeObserver(() => {
    if (width === form.clientWidth) return;
    width = form.clientWidth;
    resizeText(memo);
  }).observe(form);
  const whole = field("whole");
  let current: CalendarEvent | undefined;
  function sync() {
    const holiday = field("kind").value === "HOLIDAY";
    group.hidden = group.disabled = holiday;
    field("label").parentElement!.hidden = !holiday;
    for (const key of ["begin", "finish"]) {
      field(key).disabled = field(key).parentElement!.hidden = whole.checked;
    }
  }
  field("kind").onchange = whole.onchange = sync;
  field("from").onchange = () => {
    if (field("from").value > field("to").value)
      field("to").value = field("from").value;
  };
  const time = (key: string) =>
    field(key).value.replace(/^(\d\d)(\d\d)$/, "$1:$2");
  for (const key of ["begin", "finish"])
    field(key).onblur = () => (field(key).value = time(key));
  async function submit(deleting: boolean) {
    if (form.inert) return;
    const from = field("from").value;
    const to = field("to").value;
    const start = from + "T" + (whole.checked ? "00:00" : time("begin"));
    const end =
      whole.checked && to
        ? shiftDate(to, 1) + "T00:00"
        : to + "T" + time("finish");
    if (!deleting && end <= start) {
      message.textContent = "종료 일시를 시작 일시보다 늦게 설정해 주세요.";
      return;
    }
    const version = { id: current?.id, updated_at: current?.updated_at };
    form.inert = true;
    try {
      let saved: CalendarEvent | undefined;
      if (deleting) await request("deleteEvent", version);
      else
        saved = await request("saveEvent", {
          ...version,
          kind: field("kind").value,
          start,
          end,
          title: field("label").value,
          memo: memo.value.trim() || null,
          country: field("country").value,
          city: field("city").value,
        });
      dialog.close();
      refresh(saved?.id ?? current!.id, saved);
    } catch (error) {
      message.textContent = String(error);
    } finally {
      form.inert = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    void submit(false);
  };
  remove.onclick = () => void submit(true);
  dialog.oncancel = (e) => {
    if (form.inert) e.preventDefault();
  };
  form.querySelector<HTMLButtonElement>("#event-close")!.onclick = () =>
    dialog.close();
  return (date: string, e?: CalendarEvent) => {
    current = e;
    memo.value = e?.memo ?? "";
    message.textContent = "";
    remove.hidden = !e;
    field("kind").value = e?.kind ?? "GUEST_WORK";
    field("label").value = e?.title ?? "";
    place.show(e ?? { country: null, city: null });
    whole.checked =
      !!e && e.start.endsWith("T00:00") && e.end.endsWith("T00:00");
    field("from").value = e?.start.slice(0, 10) ?? date;
    const last = e?.end.slice(0, 10) ?? date;
    field("to").value = whole.checked ? shiftDate(last, -1) : last;
    field("begin").value = e?.start.slice(11) ?? "10:00";
    field("finish").value = e?.end.slice(11) ?? "18:00";
    sync();
    dialog.showModal();
    resizeText(memo);
    dialog.scrollTop = 0;
  };
}
function shiftDate(date: string, n: number) {
  return new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
}
