import { confirmationPath, encodeReceipt, type Quote } from "../shared/receipt";

const form = document.querySelector<HTMLFormElement>("#receipt")!;
const list = document.getElementById("quotes")!;
const blank = list.querySelector("fieldset")!.cloneNode(true);
const extra = document.querySelector<HTMLTemplateElement>("#extra")!;
const result = document.getElementById("result")!;
const link = result.querySelector("a")!;
const field = result.querySelector("input")!;
const feedback = result.querySelector("span")!;

const limit = form.querySelector<HTMLInputElement>("#limit")!;
const lengthLabel = form.querySelector<HTMLOutputElement>("#length")!;
const create = form.querySelector<HTMLButtonElement>('[type="submit"]')!;

// Only prefill the three public fields. Never load a customer record here.
const defaults = new URLSearchParams(location.hash.slice(1));
for (const key of ["code", "date", "price"]) {
  const input = form.elements.namedItem(key) as
    HTMLInputElement | HTMLTextAreaElement;
  if (defaults.has(key)) input.value = defaults.get(key)!;
}

function refresh() {
  result.hidden = true;
  link.removeAttribute("href");
  field.value = feedback.textContent = "";
  const url = receiptUrl();
  const max = limit.valueAsNumber;
  const valid = limit.validity.valid;
  const excess = url.length - max;
  create.disabled = !valid || excess > 0;
  lengthLabel.toggleAttribute("data-error", create.disabled);
  lengthLabel.textContent = valid
    ? `현재 URL ${url.length} / ${max}자` +
      (excess > 0
        ? ` · ${excess}자 초과. 안내문이나 견적을 줄이거나 최대 길이를 늘려 주세요.`
        : "")
    : "최대 길이를 1 이상의 정수로 입력해 주세요.";
  return url;
}

function renumber() {
  list.querySelectorAll("fieldset").forEach((group, index) => {
    group.querySelector("[data-number]")!.textContent = String(index + 1);
    group.querySelector<HTMLButtonElement>("[data-remove-tattoo]")!.hidden =
      list.childElementCount === 1;
  });
}

form.addEventListener("input", refresh);
window.addEventListener("pageshow", refresh);
form.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button[type="button"]');
  if (!button) return;
  if (button.id === "add-tattoo") {
    const quote = blank.cloneNode(true) as HTMLFieldSetElement;
    list.append(quote);
    renumber();
    refresh();
    quote.querySelector("textarea")!.focus();
    return;
  }
  const group = button.closest("fieldset")!;
  if (button.hasAttribute("data-add-line")) {
    const line = extra.content.firstElementChild!.cloneNode(
      true,
    ) as HTMLElement;
    group.querySelector("[data-extras]")!.append(line);
    line.querySelector("input")!.focus();
  } else if (button.hasAttribute("data-remove-line")) {
    button.closest(".line")!.remove();
    group.querySelector<HTMLButtonElement>("[data-add-line]")!.focus();
  } else if (
    button.hasAttribute("data-remove-tattoo") &&
    list.childElementCount > 1
  ) {
    const next = group.nextElementSibling ?? group.previousElementSibling;
    group.remove();
    renumber();
    next?.querySelector("textarea")?.focus();
  }
  refresh();
});

function readQuote(group: HTMLFieldSetElement): Quote {
  const extras = Array.from(group.querySelectorAll(".line"), (line) => ({
    operator: line.querySelector("input")!.value.trim() || "+",
    formula: line.querySelector("textarea")!.value,
  })).filter((row) => row.formula.trim());
  return {
    formula:
      group.querySelector<HTMLTextAreaElement>('[name="formula"]')!.value,
    extras,
    duration:
      group.querySelector<HTMLTextAreaElement>('[name="duration"]')!.value,
  };
}

function receiptUrl() {
  const data = new FormData(form);
  const url = new URL(confirmationPath("en"), location.origin);
  const fragment = encodeReceipt({
    code: String(data.get("code") ?? "")
      .trim()
      .toUpperCase(),
    date: String(data.get("date") ?? ""),
    price: String(data.get("price") ?? ""),
    notice: String(data.get("notice") ?? ""),
    tattoos: Array.from(list.querySelectorAll("fieldset"), readQuote),
  });
  return url.href + "#" + fragment;
}

refresh();
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const url = refresh();
  if (create.disabled) return;
  field.value = link.href = url;
  result.hidden = false;
  feedback.textContent = "";
});

result.querySelector("button")!.addEventListener("click", async () => {
  const url = field.value;
  if (
    !url ||
    url !== receiptUrl() ||
    !limit.validity.valid ||
    url.length > limit.valueAsNumber
  ) {
    refresh();
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    if (field.value === url) feedback.textContent = "복사 완료";
  } catch {
    if (field.value !== url) return;
    field.focus();
    field.select();
    feedback.textContent = "선택한 링크를 직접 복사해 주세요.";
  }
});
