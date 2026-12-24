// Only accept the two raster formats produced by the editor's canvas.
export const welcomePath = "/everything-donut/welcome-to-everything-club/";
export const cardPreviewPath = "/everything-donut/club-card/";
export const maxImageLength = 96000;

export function cardHash(photo: string, caption: string) {
  const payload = photo.split(",")[1].replaceAll("+", "-").replaceAll("/", "_");
  const format = photo.startsWith("data:image/webp;") ? "w" : "j";
  return "#club=" + format + payload + "&text=" + encodeURIComponent(caption);
}

export function readCard(hash: string) {
  if (hash.length > maxImageLength + 2400 || !hash.startsWith("#club=")) return;
  const params = new URLSearchParams(hash.slice(1));
  const data = params.get("club") ?? "";
  const caption = params.get("text");
  if (
    caption === null ||
    caption.length > 240 ||
    data.length > maxImageLength ||
    !/^[wj][A-Za-z0-9_-]+={0,2}$/.test(data)
  )
    return;
  const format = data[0] === "w" ? "webp" : "jpeg";
  const payload = data.slice(1).replaceAll("-", "+").replaceAll("_", "/");
  return { photo: "data:image/" + format + ";base64," + payload, caption };
}
