import { displaySource } from "../../shared/club-pixels";
import { readCard } from "../../shared/club-card";

export function displayPhoto(figure: HTMLElement) {
  const frame = figure.querySelector<HTMLElement>(".tattoo-frame")!;
  const caption = figure.querySelector<HTMLElement>("figcaption")!;
  frame.replaceChildren();
  caption.textContent = caption.dataset.sample ?? "";
  caption.hidden = !caption.textContent;
  const card = readCard(location.hash);
  if (!card) return;
  const photo = new Image();
  photo.alt =
    document.documentElement.lang === "ko" ? "타투 사진" : "Tattoo photo";
  photo.onload = () => {
    if (photo.parentNode !== frame) return;
    caption.textContent = card.caption;
    caption.hidden = !card.caption;
  };
  photo.onerror = () => photo.remove();
  frame.append(photo);
  photo.src = displaySource(card.photo);
}
