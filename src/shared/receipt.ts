import type { Language } from "./i18n/languages";

export const confirmationPath = (lang: Language) =>
  (lang === "ko" ? "/ko" : "") + "/everything-donut/booking-confirmation/";

export interface Quote {
  formula: string;
  extras: { operator: string; formula: string }[];
  duration: string;
}

export interface Receipt {
  code?: string;
  date: string;
  tattoos: Quote[];
  price: string;
  notice: string;
}

function fromBase64url(text: string) {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(binary, (ch) => ch.charCodeAt(0)),
  );
}

// v7 reserves % exclusively for transport. A messenger may encode a copied
// link again, but cannot turn a literal "%23" in the receipt into a heading.
function encodeField(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[^a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ.,:+*/-]/gu, (char) => {
      if (char === " ") return "_";
      if (char === "\n") return ";";
      if (char.codePointAt(0)! > 127 && !/\s/u.test(char)) return char;
      if (char.codePointAt(0)! > 127)
        return encodeURIComponent(char).replaceAll("%", "=");
      return (
        "=" + char.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()
      );
    });
}

function unwrapTransport(raw: string) {
  for (let i = 0; i < 2 && raw.includes("%"); i++)
    raw = decodeURIComponent(raw);
  if (raw.includes("%") || /=(?![0-9a-f]{2})/i.test(raw))
    throw new Error("Invalid receipt escape");
  return raw;
}

export function encodeReceipt({ code, date, tattoos, price, notice }: Receipt) {
  const groups = [
    code ? [date, price, notice, code] : [date, price, notice],
    ...tattoos.map(({ formula, duration, extras }) => [
      formula,
      duration,
      ...extras.flatMap((item) => [item.operator, item.formula]),
    ]),
  ];
  return (
    (code ? "v8." : "v7.") +
    groups.map((group) => group.map(encodeField).join("~")).join("!") +
    "!x"
  );
}

function decodeCompact(raw: string) {
  const legacy = raw.startsWith("v3.");
  const numbered = raw.startsWith("v8.");
  const current = numbered || raw.startsWith("v7.");
  if (current) raw = unwrapTransport(raw);
  const multiline = current || raw.startsWith("v6.");
  const space = multiline || raw.startsWith("v5.") ? "_" : "+";
  function decodeField(text: string) {
    if (multiline) text = text.replaceAll(";", "\n");
    if (current) text = text.replaceAll("=", "%");
    return legacy && text.startsWith(":")
      ? fromBase64url(text.slice(1))
      : decodeURIComponent(text.replaceAll(space, " "));
  }
  if (!raw.endsWith("!x")) return null;
  const [header, ...rows] = raw.slice(3, -2).split("!");
  const fields = header.split("~").map(decodeField);
  if (fields.length !== (numbered ? 4 : 3)) return null;
  if (numbered && !/^[A-Z0-9]{5}$/.test(fields[3])) return null;
  const [date, price, originalNotice] = fields;
  // Only recover double-escaped Markdown heading markers in old v6 notes.
  const notice = raw.startsWith("v6.")
    ? originalNotice.replace(/^(?:%23){1,6}(?=[ \t])/gm, (hashes) =>
        "#".repeat(hashes.length / 3),
      )
    : originalNotice;
  const tattoos: Quote[] = [];
  for (const row of rows) {
    const values = row.split("~").map(decodeField);
    if (values.length % 2 !== 0) return null;
    const [formula, duration, ...pairs] = values;
    const extras: Quote["extras"] = [];
    for (let i = 0; i < pairs.length; i += 2)
      extras.push({ operator: pairs[i], formula: pairs[i + 1] });
    tattoos.push({ formula, duration, extras });
  }
  return {
    date,
    price,
    notice,
    tattoos,
    ...(numbered && { code: fields[3] }),
    markdown: true,
  };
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
  try {
    if (/^v[345678]\./.test(raw)) return decodeCompact(raw);
    if (!/^v[12]\.[A-Za-z0-9_-]+$/.test(raw)) return null;
    const values: unknown = JSON.parse(fromBase64url(raw.slice(3)));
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
