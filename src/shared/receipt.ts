import type { Language } from "./i18n/languages";

export const confirmationPath = (lang: Language) =>
  (lang === "ko" ? "/ko" : "") + "/everything-donut/booking-confirmation/";

export interface Quote {
  formula: string;
  extras: { operator: string; formula: string }[];
  duration: string;
}

export interface Receipt {
  date: string;
  tattoos: Quote[];
  price: string;
  notice: string;
}

// Compact tuples keep shared links short. Expressions are always plain text.
export function encodeReceipt({ date, tattoos, price, notice }: Receipt) {
  const rows = tattoos.map(({ formula, extras, duration }) => [
    formula,
    extras.map(({ operator, formula }) => [operator, formula]),
    duration,
  ]);
  const bytes = new TextEncoder().encode(
    JSON.stringify([date, rows, price, notice]),
  );
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return (
    "v2." +
    btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
  );
}

function legacyReceipt(
  date = "",
  formula = "",
  price = "",
  duration = "",
  notice = "",
) {
  return {
    date,
    tattoos: [{ formula, extras: [], duration }],
    price,
    notice,
    markdown: false,
  };
}

function strings(value: unknown, count: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === count &&
    value.every((item) => typeof item === "string")
  );
}

export function decodeReceipt(
  hash: string,
): (Receipt & { markdown: boolean }) | null {
  const raw = hash.slice(1);
  if (!raw || raw.startsWith("date=")) {
    const params = new URLSearchParams(raw);
    return legacyReceipt(
      ...["date", "formula", "price", "duration", "notice"].map(
        (key) => params.get(key) ?? "",
      ),
    );
  }
  if (!/^v[12]\.[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const binary = atob(raw.slice(3).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const values: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (raw.startsWith("v1.")) {
      return strings(values, 5) ? legacyReceipt(...values) : null;
    }
    if (!Array.isArray(values) || values.length !== 4) return null;
    const [date, rows, price, notice] = values;
    if (!strings([date, price, notice], 3) || !Array.isArray(rows)) return null;
    const tattoos: Quote[] = [];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 3) return null;
      const [formula, additions, duration] = row;
      if (!strings([formula, duration], 2) || !Array.isArray(additions))
        return null;
      const extras: Quote["extras"] = [];
      for (const pair of additions) {
        if (!strings(pair, 2)) return null;
        extras.push({ operator: pair[0], formula: pair[1] });
      }
      tattoos.push({ formula, extras, duration });
    }
    return { date, tattoos, price, notice, markdown: true };
  } catch {
    return null;
  }
}
