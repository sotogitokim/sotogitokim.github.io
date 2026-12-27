import { pixelPrefix, pixelWidth } from "./club-pixels.ts";
export const afterPath = "/everything-donut/after-linkhub/";
export const welcomePath = "/everything-donut/welcome-to-everything-club/";
const cardPreviewPath = "/everything-donut/club-card/";
export const maxImageLength = 96000;
export const maxCaptionLength = 240;
// A UTF-16 code unit can take up to nine URL characters after percent encoding.
const maxHashLength = maxImageLength + maxCaptionLength * 9 + 12;

export function cardLinks(
  origin: string,
  language: string,
  photo: string,
  caption: string,
) {
  const prefix = language === "ko" ? "/ko" : "";
  const hash = photo ? cardHash(photo, caption) : "";
  return {
    after: new URL(prefix + afterPath + hash, origin).href,
    guest: new URL(prefix + welcomePath + hash, origin).href,
    preview: new URL(cardPreviewPath + hash, origin).href,
  };
}

function compact(value: string) {
  return value.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function restore(value: string) {
  return value
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
}

export function cardHash(photo: string, caption: string) {
  const format = photo.startsWith(pixelPrefix)
    ? "p"
    : photo.startsWith("data:image/webp;")
      ? "w"
      : "j";
  const text = compact(
    btoa(String.fromCharCode(...new TextEncoder().encode(caption))),
  );
  return "#club=" + format + compact(photo.split(",")[1]) + "." + text + "x";
}

export function photoBudget(
  origin: string,
  language: string,
  caption: string,
  limit: number,
) {
  const urls = cardLinks(origin, language, "data:image/webp;base64,", caption);
  return Math.min(
    maxImageLength - 1,
    limit - Math.max(urls.guest.length, urls.after.length, urls.preview.length),
  );
}

export function readCard(hash: string) {
  if (hash.length > maxHashLength || !hash.startsWith("#club=")) return;
  if (hash.includes("&text=")) return readLegacyCard(hash);
  const match = /^#club=([wjp])([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]*)x$/.exec(hash);
  if (!match) return;
  const [, format, data, text] = match;
  if (
    data.length >= maxImageLength ||
    data.length % 4 === 1 ||
    text.length > maxCaptionLength * 4
  )
    return;
  if (format === "p" && !pixelWidth(data)) return;
  try {
    const caption = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(atob(restore(text)), (c) => c.charCodeAt(0)),
    );
    if (caption.length > maxCaptionLength) return;
    const prefix =
      format === "p"
        ? pixelPrefix
        : "data:image/" + (format === "w" ? "webp" : "jpeg") + ";base64,";
    return { photo: prefix + restore(data), caption };
  } catch {
    return;
  }
}

function readLegacyCard(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  const data = params.get("club") ?? "";
  const caption = params.get("text");
  if (
    caption === null ||
    caption.length > maxCaptionLength ||
    data.length > maxImageLength ||
    !/^[wj][A-Za-z0-9_-]+={0,2}$/.test(data)
  )
    return;
  const format = data[0] === "w" ? "webp" : "jpeg";
  const payload = data.slice(1).replaceAll("-", "+").replaceAll("_", "/");
  return { photo: "data:image/" + format + ";base64," + payload, caption };
}

// Keep the original photo fragment intact without embedding a second URL.
export function afterLinkFromWelcome(input: string, origin: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const prefix = url.pathname.startsWith("/ko/") ? "/ko" : "";
  if (
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.search ||
    url.pathname.replace(/\/?$/, "/") !== prefix + welcomePath ||
    (url.hash && !welcomeToken(url.hash) && !readCard(url.hash))
  )
    return null;
  url.pathname = prefix + afterPath;
  return url.href;
}

// A reference, not an inline image. Only welcome-image can verify its signature.
export function welcomeToken(hash: string) {
  if (hash.length > 900) return;
  return /^#club=r([\w-]+\.[\w-]+\.[\w-]+)$/.exec(hash)?.[1];
}

export function sharedLinks(origin: string, language: string, token: string) {
  const hash = "#club=r" + token;
  if (!welcomeToken(hash)) throw new Error("Invalid Welcome reference");
  const links = cardLinks(origin, language, "", "");
  const urls = {
    guest: links.guest + hash,
    after: links.after + hash,
    preview: links.preview + hash,
  };
  if (Object.values(urls).some((url) => url.length >= 1000))
    throw new Error("Link too long");
  return urls;
}
