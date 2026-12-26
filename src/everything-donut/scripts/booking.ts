import { localDate, setupDates } from "./booking-calendar";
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
type Field = HTMLInputElement | HTMLTextAreaElement;
const duplicateDate = form.querySelector<HTMLElement>("#duplicate-date")!;
const reachedLimit = new WeakSet<Field>();
const dmWarning = form.querySelector<HTMLElement>("#dm-warning")!;
const dmWarningThreshold = 1000;
const notes = form.querySelector<HTMLTextAreaElement>('[name="notes"]')!;
let lastRequest = notes;
const warnings = new Map<Field, HTMLElement>();
let warningId = 0;
const confirmation =
  form.querySelector<HTMLInputElement>('[name="confirmed"]')!;
let showConfirmationWarning = false;

function showWarnings(messages: Map<Field, string>) {
  for (const [field, warning] of warnings) {
    if (messages.has(field)) continue;
    warning.remove();
    field.removeAttribute("aria-describedby");
    warnings.delete(field);
  }
  for (const [field, text] of messages) {
    let warning = warnings.get(field);
    if (!warning) {
      warning = document.createElement("span");
      warning.className = "field-warning";
      warning.id = "field-warning-" + ++warningId;
      warning.setAttribute("role", "status");
      const mark = document.createElement("span");
      mark.className = "warning";
      warning.append(mark);
      field.closest("p, [data-detail]")!.append(warning);
      field.setAttribute("aria-describedby", warning.id);
      warnings.set(field, warning);
    }
    warning.hidden = false;
    if (warning.textContent !== text)
      warning.firstElementChild!.textContent = text;
  }
}

setupDates(form);

function validDate(value: string) {
  if (!/^[0-9]{8}$/.test(value) || value.startsWith("0000")) return false;
  const iso =
    value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6);
  const parsed = new Date(iso + "T00:00:00Z");
  return !isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso);
}

function tattooText(row: HTMLFieldSetElement, index: number) {
  const title = t.tattoo + " " + (index + 1);
  row.querySelector("[data-number]")!.textContent = String(index + 1);
  row.querySelector<HTMLButtonElement>("[data-remove]")!.hidden =
    list.childElementCount === 1;
  const type = row.querySelector("select")!;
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
    return t.approx + " " + cm + " cm";
  }
  return [
    `[${title}]`,
    t.type + ": " + (type.value ? type.selectedOptions[0].text : t.none),
    t.placement + ": " + field("placement"),
    t.size + ": " + field("size"),
  ].join("\n");
}

function update() {
  feedback.textContent = "";
  dmWarning.hidden = true;
  const today = localDate();
  const problems = new Map<Field, string>();
  const data = new FormData(form);
  const read = (key: string) => String(data.get(key) ?? "").trim();
  const name = read("name"),
    birth = read("birth");
  let missing = !name || !birth;
  if (birth && (!validDate(birth) || birth > today.replaceAll("-", "")))
    problems.set(
      form.querySelector<HTMLInputElement>('[name="birth"]')!,
      t.birthError,
    );
  const lines = [
    "[Everything Donut — " + t.title + "]",
    "",
    t.name + ": " + name,
    t.birth + ": " + birth,
    "",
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
  const dates = new Set<string>();
  let hasDuplicate = false;
  const notices = new Map<Field, string>();
  form.querySelectorAll<HTMLInputElement>("[data-date]").forEach((input, i) => {
    input.min = today;
    if (input.value && input.value < today) input.value = "";
    if (input.type === "hidden") {
      input.previousElementSibling!.querySelector("span")!.textContent =
        input.value.replaceAll("-", "/") || "YYYY/MM/DD";
    }
    const value = input.value.replaceAll("-", "");
    if (value && dates.has(value)) hasDuplicate = true;
    if (value) dates.add(value);
    lines.push(
      t.ranks[i] + ": " + (input.value.replaceAll("-", "/") || t.none),
    );
  });
  duplicateDate.hidden = !hasDuplicate;
  const summary = [...lines];
  list.querySelectorAll("fieldset").forEach((row, i) => {
    const details = tattooText(row, i);
    const description = row.querySelector("textarea")!.value.trim();
    summary.push("", details);
    lines.push("", details, t.description + ": " + (description || t.none));
  });
  lines.push("", t.notes, read("notes") || t.none);
  if (confirmation.checked) {
    showConfirmationWarning = false;
    lines.push("", t.confirm);
    summary.push("", t.confirm);
  } else if (showConfirmationWarning) {
    problems.set(confirmation, t.check);
  }
  message.value = lines.join("\n");
  for (const field of form.querySelectorAll<Field>("[maxlength]:enabled")) {
    if (
      reachedLimit.has(field) ||
      (field.name !== "birth" && field.value.length >= field.maxLength)
    ) {
      const limit = t.lengthWarning.replace("{n}", String(field.maxLength));
      notices.set(
        field,
        field.name === "birth" || field.name === "name"
          ? limit
          : limit + " " + t.splitMessage,
      );
    }
  }
  if (message.value.length > dmWarningThreshold) {
    if (!lastRequest.isConnected) lastRequest = notes;
    const limit = dmWarningThreshold.toLocaleString(lang);
    notices.set(
      lastRequest,
      t.totalLengthWarning.replace("{n}", limit) + " " + t.splitMessage,
    );
  }
  showWarnings(new Map([...notices, ...problems]));
  copy.ariaDisabled = String(
    !confirmation.checked || missing || problems.size > 0,
  );
  return summary;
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
// Keep the original answer intact when a paste would exceed maxlength.
function checkLength(event: Event, text: string | null) {
  const field = event.target;
  if (
    !(
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ) ||
    field.maxLength < 0 ||
    !text ||
    !event.cancelable
  )
    return;
  const selected = (field.selectionEnd ?? 0) - (field.selectionStart ?? 0);
  if (field.value.length - selected + text.length <= field.maxLength) return;
  event.preventDefault();
  reachedLimit.add(field);
  update();
}
form.addEventListener("paste", (event) => {
  checkLength(
    event,
    event.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n") ?? null,
  );
});
form.addEventListener("beforeinput", (event) => {
  if (!event.isComposing) checkLength(event, event.data);
});
form.addEventListener("input", (event) => {
  if (
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLTextAreaElement
  ) {
    reachedLimit.delete(event.target);
    if (
      event.target instanceof HTMLTextAreaElement &&
      (event.target.name === "description" || event.target.name === "notes")
    )
      lastRequest = event.target;
  }
  update();
});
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
  showConfirmationWarning = !confirmation.checked;
  const summary = update();
  if (showConfirmationWarning) confirmation.focus();
  if (copy.ariaDisabled === "true") return;
  const original = message.value;
  const shortened = original.length > dmWarningThreshold;
  const text = shortened ? summary.join("\n") : original;
  try {
    await navigator.clipboard.writeText(text);
    if (message.value !== original) return;
    if (shortened) {
      const warning = warnings.get(lastRequest);
      if (warning) warning.hidden = true;
      dmWarning.hidden = false;
    } else feedback.textContent = t.copied;
  } catch {
    if (message.value !== original) return;
    message.value = text;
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
