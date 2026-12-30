export function bindReorder(grid: HTMLElement, isSorting: () => boolean) {
  let drag: HTMLElement | undefined;
  function move(el: HTMLElement, target: Element) {
    if (el === target) return;
    if (el.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)
      target.after(el);
    else target.before(el);
  }
  grid.onpointerdown = (e) => {
    if (!isSorting() || !e.isPrimary) return;
    drag = (e.target as Element).closest<HTMLElement>(".specimen") ?? undefined;
    if (!drag) return;
    grid.setPointerCapture(e.pointerId);
    drag.classList.add("dragging");
  };
  grid.onpointermove = (e) => {
    if (!drag || !grid.hasPointerCapture(e.pointerId)) return;
    const target = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest(".specimen");
    if (target) move(drag, target);
    if (e.clientY < 64 || e.clientY > innerHeight - 64)
      window.scrollBy(0, e.clientY < 64 ? -18 : 18);
  };
  grid.onlostpointercapture = () => {
    drag?.classList.remove("dragging");
    drag = undefined;
  };
  grid.onkeydown = (e) => {
    if (!isSorting() || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const el = e.target as HTMLElement;
    const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const delta = (
      {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -cols,
        ArrowDown: cols,
      } as Record<string, number>
    )[e.key];
    const target = grid.children[Array.from(grid.children).indexOf(el) + delta];
    if (target) {
      move(el, target);
      el.focus();
    }
  };
}
