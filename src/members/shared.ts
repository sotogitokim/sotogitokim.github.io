import { api } from "./api";
import { imageBatch } from "./cache";
export type Member = { serial_number: string; name: string; image: string };
export type Detail = { minimum_length: number; description: string };

const renew = imageBatch(async (serials) => {
  const admin = !!document.querySelector("[data-admin]");
  const token = admin
    ? await (await import("../admin/auth")).adminToken()
    : undefined;
  return api(admin ? "adminImages" : "images", token, JSON.stringify(serials));
});

// Retain the same signed URL while it is usable. A new object key always wins.
const links = new Map<string, { url: string; until: number }>();
function remember(key: string, url: string) {
  links.set(key, { url, until: Date.now() + 55 * 60_000 });
  if (links.size > 500) links.delete(links.keys().next().value!);
}
export function setImage(img: HTMLImageElement, member: Member) {
  const key = member.image.split("?")[0];
  const cached = links.get(key);
  if (cached && cached.until > Date.now()) member.image = cached.url;
  else if (cached?.url !== member.image) remember(key, member.image);
  img.alt = member.name;
  const original = member.image;
  img.onerror = async () => {
    img.onerror = null;
    const url = await renew(member.serial_number);
    if (
      !url ||
      !img.isConnected ||
      img.getAttribute("src") !== original ||
      url.split("?")[0] !== key
    )
      return;
    remember(key, url);
    member.image = url;
    img.src = url;
  };
  if (
    img.getAttribute("src") !== original ||
    (img.complete && !img.naturalWidth)
  )
    img.src = original;
}
export function updateCard(el: HTMLElement, member: Member) {
  el.dataset.serial = member.serial_number;
  if (el instanceof HTMLAnchorElement) el.href = "#" + member.serial_number;
  el.querySelector("i")!.textContent = "(" + member.serial_number + ")";
  el.querySelector("span")!.textContent = member.name;
  setImage(el.querySelector("img")!, member);
}

export function card(member: Member, admin = false) {
  const el = document.createElement(admin ? "button" : "a");
  el.className = "specimen";
  const img = document.createElement("img");
  img.loading = "lazy";
  img.draggable = false;
  el.append(document.createElement("i"), document.createElement("span"), img);
  updateCard(el, member);
  return el;
}
