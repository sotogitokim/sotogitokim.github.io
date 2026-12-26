export function localDate(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

const calendar = document.querySelector<HTMLDialogElement>("#date-calendar")!;
const days = calendar.querySelector<HTMLElement>(".calendar-days")!;
const previous = calendar.querySelector<HTMLButtonElement>("[data-prev]")!;
const next = calendar.querySelector<HTMLButtonElement>("[data-next]")!;
const clear = calendar.querySelector<HTMLButtonElement>("[data-clear]")!;
const close = calendar.querySelector<HTMLButtonElement>("[data-close]")!;
let active: HTMLInputElement;
let month: Date;

function choose(value: string) {
  if (value && value < localDate()) {
    render();
    return;
  }
  active.value = value;
  active.dispatchEvent(new Event("change", { bubbles: true }));
  calendar.close();
}

function render() {
  const lang = document.documentElement.lang;
  const ko = lang === "ko";
  const today = localDate();
  const start = today.slice(0, 7) + "-01";
  if (localDate(month) < start) month = new Date(start + "T12:00:00");
  previous.disabled = localDate(month) === start;
  previous.ariaLabel = ko ? "이전 달" : "Previous month";
  next.ariaLabel = ko ? "다음 달" : "Next month";
  clear.textContent = ko ? "지우기" : "Clear";
  close.textContent = ko ? "닫기" : "Close";
  calendar.querySelector("strong")!.textContent = month.toLocaleDateString(
    lang,
    { month: "long", year: "numeric" },
  );
  days.replaceChildren();
  for (const name of ko
    ? "일월화수목금토"
    : ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]) {
    const label = document.createElement("span");
    label.textContent = name;
    days.append(label);
  }
  const date = new Date(month);
  while (date.getMonth() === month.getMonth()) {
    const value = localDate(date);
    const button = document.createElement("button");
    button.textContent = String(date.getDate());
    if (date.getDate() === 1)
      button.style.gridColumnStart = String(date.getDay() + 1);
    button.disabled = value < today;
    button.setAttribute("aria-pressed", String(value === active.value));
    button.onclick = () => choose(value);
    days.append(button);
    date.setDate(date.getDate() + 1);
  }
}

previous.onclick = () => {
  month.setMonth(month.getMonth() - 1);
  render();
};
next.onclick = () => {
  month.setMonth(month.getMonth() + 1);
  render();
};
clear.onclick = () => choose("");

export function setupDates(form: HTMLFormElement) {
  if (
    !matchMedia("(pointer: coarse), (max-width: 48rem)").matches ||
    !calendar.showModal
  )
    return;
  for (const input of form.querySelectorAll<HTMLInputElement>("[data-date]")) {
    const trigger = input.previousElementSibling as HTMLButtonElement;
    input.type = "hidden";
    trigger.hidden = false;
    trigger.onclick = () => {
      active = input;
      month = new Date(
        (input.value || localDate()).slice(0, 7) + "-01T12:00:00",
      );
      render();
      calendar.showModal();
    };
  }
}
