import { displaySource } from "../../shared/club-pixels";
import { readCard, welcomeToken } from "../../shared/club-card";
import { callFunction } from "../../shared/functions";

const pending = new WeakMap<HTMLElement, Promise<void>>();

// Share one in-flight request and its result within this document only.
let current: { token: string; request: ReturnType<typeof fetchPhoto> } | undefined;

async function fetchPhoto(token: string) {
  const res = await callFunction("welcome-image", token);
  if (res.status === 410) return null;
  if (!res.ok || res.headers.get("content-type") !== "image/jpeg")
    throw new Error("unavailable");
  const encoded = res.headers.get("x-caption") || "";
  const caption = new TextDecoder().decode(
    Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
  );
  return { blob: await res.blob(), caption };
}

function sharedPhoto(token: string) {
  if (current?.token === token) return current.request;
  const request = fetchPhoto(token).catch((error) => {
    if (current?.request === request) current = undefined;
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
  if (!token) current = undefined;
  const card = readCard(hash);
  describe(token ? "" : (caption.dataset.sample ?? ""));
  if (!card && !token) return;
  let url = "";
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
      text = result.caption;
      url = URL.createObjectURL(result.blob);
    }
    const photo = new Image();
    photo.alt = ko ? "타투 사진" : "Tattoo photo";
    photo.src = card ? displaySource(card.photo) : url;
    await photo.decode();
    if (location.hash !== hash) return;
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
