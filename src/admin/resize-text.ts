export function resizeText(area: HTMLTextAreaElement) {
  if (!area.clientWidth) return;
  area.style.height = "auto";
  area.style.height =
    area.scrollHeight + area.offsetHeight - area.clientHeight + "px";
}
