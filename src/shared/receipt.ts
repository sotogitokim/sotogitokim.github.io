import type { Language } from "./i18n/languages";

export const confirmationPath = (lang: Language) =>
  (lang === "ko" ? "/ko" : "") + "/everything-donut/booking-confirmation/";

export const receiptFields = ["date", "formula", "price", "duration"] as const;

// v1 stores five UTF-8 strings in a fixed order. Encoding does not authenticate them.
const fields = [...receiptFields, "notice"] as const;

export function encodeReceipt(data: FormData) {
  const values = fields.map((key) => String(data.get(key) ?? ""));
  const bytes = new TextEncoder().encode(JSON.stringify(values));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return (
    "v1." +
    btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
  );
}

export function decodeReceipt(hash: string) {
  const raw = hash.slice(1);
  // Older links used #date=...&formula=... directly.
  if (!raw || raw.startsWith("date=")) return new URLSearchParams(raw);
  if (!/^v1\.[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const binary = atob(raw.slice(3).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const values: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (
      !Array.isArray(values) ||
      values.length !== fields.length ||
      !values.every((value) => typeof value === "string")
    )
      return null;
    const params = new URLSearchParams();
    fields.forEach((key, i) => params.set(key, values[i]));
    return params;
  } catch {
    return null;
  }
}
