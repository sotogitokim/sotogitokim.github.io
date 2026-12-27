import { displaySource } from "../../shared/club-pixels";
import { readCard, welcomeToken } from "../../shared/club-card";
import { callFunction } from "../../shared/functions";

const pending = new WeakMap<HTMLElement, Promise<void>>();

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
  const card = readCard(hash);
  describe(token ? "" : (caption.dataset.sample ?? ""));
  if (!card && !token) return;
  let url = "";
  try {
    let text = "";
    if (token) {
      const res = await callFunction("welcome-image", token);
      if (location.hash !== hash) return;
      if (res.status === 410) {
        describe(
          ko
            ? "사진 보관 기간이 만료되었거나 사진이 삭제되었습니다."
            : "The photo has expired or has been removed.",
        );
        return;
      }
      if (!res.ok || res.headers.get("content-type") !== "image/jpeg")
        throw new Error("unavailable");
      const encoded = res.headers.get("x-caption") || "";
      text = new TextDecoder().decode(
        Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
      );
      url = URL.createObjectURL(await res.blob());
    }
    const photo = new Image();
    photo.alt = ko ? "타투 사진" : "Tattoo photo";
    if (token) photo.style.objectFit = "contain";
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
