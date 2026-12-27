import { displaySource } from "../../shared/club-pixels";
import { readCard, welcomeToken } from "../../shared/club-card";
import { callFunction } from "../../shared/functions";

const pending = new WeakMap<HTMLElement, Promise<void>>();

// Share one in-flight request and its result within this document only.
let current:
  { token: string; request: ReturnType<typeof fetchPhoto> } | undefined;

async function fetchPhoto(token: string) {
  const res = await callFunction("welcome-image", token);
  if (res.status === 410) return null;
  if (!res.ok || res.headers.get("content-type") !== "image/jpeg")
    throw new Error("unavailable");
  const encoded = res.headers.get("x-caption") || "";
  const caption = new TextDecoder().decode(
    Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
  );
  const expires = Number(res.headers.get("x-expires")) * 1000 || Infinity;
  return { blob: await res.blob(), caption, expires };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let deadline = Infinity;

function release() {
  clearTimeout(timer);
  current = undefined;
  deadline = Infinity;
}

function checkExpiry() {
  clearTimeout(timer);
  if (!current || !Number.isFinite(deadline)) return;
  const remaining = deadline - Date.now();
  if (remaining > 0) {
    // A 30-day lifetime exceeds the maximum single browser timeout.
    timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    return;
  }
  current.request = Promise.resolve(null);
  deadline = Infinity;
  document.querySelectorAll<HTMLElement>(".tattoo-card").forEach(displayPhoto);
}

document.addEventListener("visibilitychange", checkExpiry);
window.addEventListener("pageshow", checkExpiry);

function sharedPhoto(token: string) {
  if (current?.token === token) {
    checkExpiry();
    return current.request;
  }
  release();
  const request = fetchPhoto(token)
    .then((result) => {
      if (current?.request !== request) return null;
      if (result) {
        deadline = result.expires;
        checkExpiry();
        if (result.expires <= Date.now()) return null;
      }
      return result;
    })
    .catch((error) => {
      if (current?.request === request) release();
      throw error;
    });
  current = { token, request };
  return request;
}

export function displayPhoto(figure: HTMLElement) {
  const job = loadPhoto(figure, location.hash);
  pending.set(figure, job);
  return job;
}

export function waitForPhoto(figure: HTMLElement) {
  return pending.get(figure) ?? displayPhoto(figure);
}

async function loadPhoto(figure: HTMLElement, hash: string) {
  const frame = figure.querySelector<HTMLElement>(".tattoo-frame")!;
  const caption = figure.querySelector<HTMLElement>("figcaption")!;
  const ko = document.documentElement.lang === "ko";
  function describe(text: string) {
    caption.textContent = text;
    caption.hidden = !text;
  }
  frame.replaceChildren();
  const token = welcomeToken(hash);
  if (!token) release();
  const card = readCard(hash);
  describe(token ? "" : (caption.dataset.sample ?? ""));
  if (!card && !token) return;
  let url = "";
  let expires = Infinity;
  try {
    let text = "";
    if (token) {
      const result = await sharedPhoto(token);
      if (location.hash !== hash) return;
      if (!result) {
        describe(
          ko
            ? "사진 보관 기간이 만료되었거나 사진이 삭제되었습니다."
            : "The photo has expired or has been removed.",
        );
        return;
      }
      expires = result.expires;
      text = result.caption;
      url = URL.createObjectURL(result.blob);
    }
    const photo = new Image();
    photo.alt = ko ? "타투 사진" : "Tattoo photo";
    photo.src = card ? displaySource(card.photo) : url;
    await photo.decode();
    if (location.hash !== hash) return;
    if (expires <= Date.now()) return checkExpiry();
    frame.replaceChildren(photo);
    describe(card ? card.caption : text);
  } catch {
    if (token && location.hash === hash)
      describe(
        ko
          ? "사진을 불러올 수 없습니다. 링크를 확인해 주세요."
          : "Unable to load the photo. Please check the link.",
      );
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
