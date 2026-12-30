export function readValue(input: HTMLInputElement | HTMLSelectElement) {
  const value = input.value.trim();
  return (
    (input.hasAttribute("data-amount") ? value.replaceAll(",", "") : value) ||
    null
  );
}
export function initPrices(
  form: HTMLFormElement,
  field: (name: string) => HTMLInputElement,
) {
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
    const formatted =
      fraction === undefined ? grouped : grouped + "." + fraction;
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
  function syncPrices(source?: HTMLInputElement) {
    const total = field("total_price");
    if (source && source !== total && source.name !== "actual_price") return;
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
    if (prices.some((input) => !input.validity.valid)) return;
    // Sum in cents so decimal USD amounts don't introduce rounding artifacts.
    const cents = prices.reduce(
      (sum, input) => sum + Math.round(Number(readValue(input)) * 100),
      0,
    );
    total.value = prices.some((input) => input.value)
      ? String(cents / 100)
      : "";
    formatAmount(total);
  }
  function amounts(root: HTMLElement = form) {
    const usd = field("currency").value === "USD";
    for (const label of root.querySelectorAll("[data-unit]"))
      label.textContent = usd ? "USD" : "원";
    for (const input of root.querySelectorAll<HTMLInputElement>(
      "[data-amount]",
    )) {
      formatAmount(input);
      input.inputMode = usd ? "decimal" : "numeric";
    }
  }
  field("currency").onchange = () => amounts();
  form.addEventListener("input", ({ target }) => {
    if (
      target instanceof HTMLInputElement &&
      target.hasAttribute("data-amount")
    ) {
      formatAmount(target);
      syncPrices(target);
    }
  });
  return { syncPrices, amounts };
}
