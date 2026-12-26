import { booking } from "../i18n/booking";
let lang =
  document.documentElement.lang === "ko" ? ("ko" as const) : ("en" as const);
let { labels: t, choices } = booking[lang];

const form = document.querySelector<HTMLFormElement>("#booking")!;
const list = form.querySelector<HTMLElement>("#tattoos")!;
const blank = list.querySelector("fieldset")!.cloneNode(true);
const copy = form.querySelector<HTMLButtonElement>("#copy")!;
const preview = form.querySelector<HTMLDetailsElement>("#preview")!;
const message = form.querySelector<HTMLTextAreaElement>("#message")!;
const feedback = form.querySelector("#feedback")!;
const errors = form.querySelector("#errors")!;

function localDate() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

function validDate(value: string) {
  if (!/^[0-9]{8}$/.test(value) || value.startsWith("0000")) return false;
  const iso =
    value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6);
  const parsed = new Date(iso + "T00:00:00Z");
  return !isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso);
}

function tattooText(
  row: HTMLFieldSetElement,
  index: number,
  problems: string[],
) {
  const title = t.tattoo + " " + (index + 1);
  row.querySelector("[data-number]")!.textContent = String(index + 1);
  row.querySelector<HTMLButtonElement>("[data-remove]")!.hidden =
    list.childElementCount === 1;
  const type = row.querySelector("select")!;
  const description = row.querySelector("textarea")!.value.trim();
  function field(key: "placement" | "size") {
    const input = row.querySelector<HTMLInputElement>(`[name="${key}"]`)!;
    input.disabled = row.querySelector<HTMLInputElement>(
      `[name="${key}Unknown"]`,
    )!.checked;
    if (input.disabled) return t.undecided;
    const value = input.value.trim();
    if (!value) return t.none;
    if (key === "placement") return value;
    const cm = value.replace(",", ".");
    if (
      !/^(?:\d+|\d*\.\d+)$/.test(cm) ||
      !Number.isFinite(Number(cm)) ||
      Number(cm) <= 0
    ) {
      problems.push(title + ": " + t.sizeError);
    }
    return t.approx + " " + cm + " cm";
  }
  return [
    `[${title}]`,
    t.type + ": " + (type.value ? type.selectedOptions[0].text : t.none),
    t.placement + ": " + field("placement"),
    t.size + ": " + field("size"),
    t.description + ": " + (description || t.none),
  ].join("\n");
}

function update() {
  feedback.textContent = "";
  const today = localDate();
  const problems: string[] = [];
  const data = new FormData(form);
  const read = (key: string) => String(data.get(key) ?? "").trim();
  const name = read("name"),
    birth = read("birth");
  let missing = !name || !birth;
  if (birth && (!validDate(birth) || birth > today.replaceAll("-", "")))
    problems.push(t.birthError);
  const lines = [
    "[Everything Donut — " + t.title + "]",
    "",
    t.name + ": " + name,
    t.birth + ": " + birth,
  ];
  for (const key of ["health", "experience"] as const) {
    const value = read(key);
    if (!value) missing = true;
    const options: Record<string, string> = choices[key];
    let answer = options[value] ?? "";
    if (key === "health") {
      const label = form.querySelector<HTMLLabelElement>(
        `[data-detail="${key}"]`,
      )!;
      const detail = label.querySelector("textarea")!;
      detail.disabled = label.hidden = value !== "yes";
      if (!detail.disabled && detail.value.trim())
        answer += " (" + detail.value.trim() + ")";
    }
    lines.push(t[key] + ": " + answer);
  }
  lines.push("", t.dates);
  form.querySelectorAll<HTMLInputElement>("[data-date]").forEach((input, i) => {
    input.min = today;
    // Keep the existing YYYYMMDD format in the copied message.
    const value = input.value.replaceAll("-", "");
    if (!input.validity.valid || (value && !validDate(value)))
      problems.push(t.ranks[i] + (lang === "ko" ? " " : ": ") + t.dateError);
    lines.push(t.ranks[i] + ": " + (value || t.none));
  });
  lines.push("", t.notes + ": " + (read("notes") || t.none));
  list
    .querySelectorAll("fieldset")
    .forEach((row, i) => lines.push("", tattooText(row, i, problems)));
  if (data.has("confirmed")) lines.push("", t.confirm);
  else problems.push(t.check);
  errors.replaceChildren();
  for (const problem of problems) {
    if (errors.hasChildNodes()) errors.append(document.createElement("br"));
    errors.append(problem);
  }
  copy.disabled = missing || problems.length > 0;
  message.value = lines.join("\n");
}
// Translate only the labels. Keep form controls and their values in memory.
function translate(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[data-label]").forEach((el) => {
    el.textContent = String(t[el.dataset.label as keyof typeof t]);
  });
  root.querySelectorAll<HTMLElement>("[data-choice]").forEach((el) => {
    const options: Record<string, string> =
      choices[el.dataset.choice as keyof typeof choices];
    el.textContent = options[el.dataset.value!];
  });
  root.querySelectorAll<HTMLInputElement>("[data-hint]").forEach((el) => {
    el.placeholder = String(t[el.dataset.hint as keyof typeof t]);
  });
  root.querySelectorAll<HTMLElement>("[data-rank]").forEach((el) => {
    el.textContent = t.ranks[Number(el.dataset.rank)];
  });
}
const switcher = document.querySelector<HTMLFormElement>(
  "[data-language-switch]",
)!;
const guide = document.querySelector("#guide")!;
const alternate = document.querySelector<HTMLTemplateElement>("#other-guide")!;
switcher.addEventListener("language-request", (event) => {
  // Translate in place so answers stay in the current form.
  event.preventDefault();
  lang = (event as CustomEvent<typeof lang>).detail;
  ({ labels: t, choices } = booking[lang]);
  document.title = t.title + " | Everything Donut";
  const previous = Array.from(guide.childNodes);
  guide.replaceChildren(alternate.content);
  alternate.content.append(...previous);
  translate(document);
  message.setAttribute("aria-label", t.preview);
  update();
});
form.addEventListener("submit", (event) => event.preventDefault());
form.addEventListener("input", update);
form.addEventListener("change", update);
form.querySelector("#add")!.addEventListener("click", () => {
  const row = blank.cloneNode(true) as HTMLFieldSetElement;
  translate(row);
  list.append(row);
  update();
  row.querySelector("legend")!.focus();
});
const sizeGuide = document.querySelector<HTMLDialogElement>("#size-guide")!;
sizeGuide.addEventListener("click", (event) => {
  if (event.target !== sizeGuide) return;
  const { left, right, top, bottom } = sizeGuide.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  if (x < left || x > right || y < top || y > bottom) sizeGuide.close();
});
list.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest(".size-help")) {
    sizeGuide.showModal();
    return;
  }
  if (list.childElementCount <= 1) return;
  const row = event.target
    .closest("button[data-remove]")
    ?.closest("[data-tattoo]");
  if (!row) return;
  const neighbor = row.nextElementSibling ?? row.previousElementSibling;
  row.remove();
  update();
  neighbor?.querySelector("legend")?.focus();
});
copy.addEventListener("click", async () => {
  update();
  if (copy.disabled) return;
  const text = message.value;
  try {
    await navigator.clipboard.writeText(text);
    if (message.value === text) feedback.textContent = t.copied;
  } catch {
    if (message.value !== text) return;
    preview.open = true;
    message.focus();
    message.select();
    feedback.textContent = t.fallback;
  }
});
window.addEventListener("pageshow", update);
update();

// Let older browsers grow editable fields along with the tattoo frame.
if (!CSS.supports("field-sizing", "content")) {
  form.addEventListener("input", ({ target }) => {
    if (!(target instanceof HTMLTextAreaElement) || target.readOnly) return;
    target.style.height = "auto";
    const borders = target.offsetHeight - target.clientHeight;
    target.style.height = target.scrollHeight + borders + "px";
  });
}
