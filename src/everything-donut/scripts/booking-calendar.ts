export function localDate(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

const fixedHolidays = new Set([
  "01-01",
  "03-01",
  "05-01",
  "05-05",
  "06-06",
  "07-17",
  "08-15",
  "10-03",
  "10-09",
  "12-25",
]);
// Add lunar, substitute and one-off dates when KASA publishes each year's calendar.
const additionalHolidays = new Set([
  "2026-02-16",
  "2026-02-17",
  "2026-02-18",
  "2026-03-02",
  "2026-05-24",
  "2026-05-25",
  "2026-06-03",
  "2026-08-17",
  "2026-09-24",
  "2026-09-25",
  "2026-09-26",
  "2026-10-05",
  "2027-02-06",
  "2027-02-07",
  "2027-02-08",
  "2027-02-09",
  "2027-05-03",
  "2027-05-13",
  "2027-07-19",
  "2027-08-16",
  "2027-09-14",
  "2027-09-15",
  "2027-09-16",
  "2027-10-04",
  "2027-10-11",
  "2027-12-27",
]);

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
  clear.textContent = ko ? "[지우기]" : "[Clear]";
  close.textContent = ko ? "[닫기]" : "[Close]";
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
  const choices = Array.from(
    active.form!.querySelectorAll<HTMLInputElement>("[data-date]"),
    (input) => input.value,
  );
  const date = new Date(month);
  while (date.getMonth() === month.getMonth()) {
    const value = localDate(date);
    const button = document.createElement("button");
    button.textContent = String(date.getDate());
    if (date.getDate() === 1)
      button.style.gridColumnStart = String(date.getDay() + 1);
    if (date.getDay() === 0 || date.getDay() === 6)
      button.classList.add("weekend");
    else if (fixedHolidays.has(value.slice(5)) || additionalHolidays.has(value))
      button.classList.add("day-off");
    const ranks = choices.flatMap((choice, i) =>
      choice === value ? [i + 1] : [],
    );
    if (ranks.length && value >= today) {
      button.classList.add("ranked");
      const badges = document.createElement("span");
      badges.className = "date-ranks";
      for (const rank of ranks) {
        const badge = document.createElement("span");
        badge.textContent = String(rank);
        badges.append(badge);
      }
      button.setAttribute(
        "aria-label",
        ko
          ? date.getDate() + "일, " + ranks.join(", ") + "순위"
          : date.getDate() + ", preference " + ranks.join(", "),
      );
      button.append(badges);
    }
    button.disabled = value < today || ranks.length > 0;
    button.setAttribute("aria-pressed", String(value === active.value));
    button.onclick = () => choose(value);
    days.append(button);
    date.setDate(date.getDate() + 1);
  }
}

calendar.addEventListener("click", (event) => {
  if (event.target !== calendar) return;
  const { left, right, top, bottom } = calendar.getBoundingClientRect();
  if (
    event.clientX < left ||
    event.clientX > right ||
    event.clientY < top ||
    event.clientY > bottom
  )
    calendar.close();
});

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
  // Native date inputs cannot disable individual dates taken by other ranks.
  if (!calendar.showModal) return;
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
