const welcomePath = "/everything-donut/welcome-to-everything-club/";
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
  const hash = cardHash(photo, caption);
  return {
    guest: new URL(prefix + welcomePath + hash, origin).href,
    preview: new URL(cardPreviewPath + hash, origin).href,
  };
}

export function cardHash(photo: string, caption: string) {
  const payload = photo.split(",")[1].replaceAll("+", "-").replaceAll("/", "_");
  const format = photo.startsWith("data:image/webp;") ? "w" : "j";
  return "#club=" + format + payload + "&text=" + encodeURIComponent(caption);
}

export function readCard(hash: string) {
  if (hash.length > maxHashLength || !hash.startsWith("#club=")) return;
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
