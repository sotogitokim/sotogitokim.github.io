import { confirmationPath, encodeReceipt, type Quote } from "../shared/receipt";

const form = document.querySelector<HTMLFormElement>("#receipt")!;
const list = document.getElementById("quotes")!;
const blank = list.querySelector("fieldset")!.cloneNode(true);
const extra = document.querySelector<HTMLTemplateElement>("#extra")!;
const result = document.getElementById("result")!;
const link = result.querySelector("a")!;
const field = result.querySelector("input")!;
const feedback = result.querySelector("span")!;

function invalidate() {
  result.hidden = true;
  link.removeAttribute("href");
  field.value = feedback.textContent = "";
}

function renumber() {
  list.querySelectorAll("fieldset").forEach((group, index) => {
    group.querySelector("[data-number]")!.textContent = String(index + 1);
    group.querySelector<HTMLButtonElement>("[data-remove-tattoo]")!.hidden =
      list.childElementCount === 1;
  });
}

form.addEventListener("input", invalidate);
form.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button[type="button"]');
  if (!button) return;
  invalidate();
  if (button.id === "add-tattoo") {
    const quote = blank.cloneNode(true) as HTMLFieldSetElement;
    list.append(quote);
    renumber();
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

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const url = new URL(confirmationPath("en"), location.origin);
  url.hash = encodeReceipt({
    date: String(data.get("date") ?? ""),
    price: String(data.get("price") ?? ""),
    notice: String(data.get("notice") ?? ""),
    tattoos: Array.from(list.querySelectorAll("fieldset"), readQuote),
  });
  field.value = link.href = url.href;
  result.hidden = false;
  feedback.textContent = "";
});

result.querySelector("button")!.addEventListener("click", async () => {
  const url = field.value;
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
