import noise from "../assets/images/tv-static.svg?url";

// Keep the browser's line breaks, including custom captions and inline colors.
function drawText(ctx: CanvasRenderingContext2D, node: Text, origin: DOMRect) {
  const style = getComputedStyle(node.parentElement!);
  ctx.font =
    style.fontStyle +
    " " +
    style.fontWeight +
    " " +
    style.fontSize +
    " " +
    style.fontFamily;
  ctx.fillStyle = style.color;
  const range = document.createRange();
  let start = 0;
  let top: number | undefined;
  function draw(end: number) {
    range.setStart(node, start);
    range.setEnd(node, end);
    const bounds = range.getBoundingClientRect();
    const line = node.data.slice(start, end).trim();
    if (line && bounds.width) {
      const metrics = ctx.measureText(line);
      const y =
        bounds.top -
        origin.top +
        (bounds.height +
          metrics.actualBoundingBoxAscent -
          metrics.actualBoundingBoxDescent) /
          2;
      ctx.fillText(line, bounds.left - origin.left, y, bounds.width);
    }
    start = end;
  }
  for (let i = 0; i < node.length; i++) {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const rect = range.getBoundingClientRect();
    if (!rect.width) continue;
    if (top !== undefined && Math.abs(top - rect.top) > 1) draw(i);
    top = rect.top;
  }
  draw(node.length);
}

export async function renderCard(card: HTMLElement) {
  const images = [...card.querySelectorAll("img")];
  const frame = card.querySelector<HTMLElement>(".tattoo-frame")!;
  const snow = new Image();
  if (!frame.firstElementChild) snow.src = noise;
  await Promise.all(
    [...images, ...(snow.src ? [snow] : [])].map((img) => img.decode()),
  );
  // A freshly mounted card starts loading its fonts on the first layout.
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await document.fonts.ready;
  frame.parentElement!.style.setProperty(
    "--photo-width",
    frame.getBoundingClientRect().width + "px",
  );
  const origin = card.getBoundingClientRect();
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / origin.width, canvas.height / origin.height);
  for (const image of images) {
    const r = image.getBoundingClientRect();
    // Match the fixed photo frame without stretching portrait uploads.
    if (image.style.objectFit === "contain") {
      const scale = Math.min(
        r.width / image.naturalWidth,
        r.height / image.naturalHeight,
      );
      const w = image.naturalWidth * scale,
        h = image.naturalHeight * scale;
      ctx.fillStyle = getComputedStyle(frame).backgroundColor;
      ctx.fillRect(r.left - origin.left, r.top - origin.top, r.width, r.height);
      ctx.drawImage(
        image,
        r.left - origin.left + (r.width - w) / 2,
        r.top - origin.top + (r.height - h) / 2,
        w,
        h,
      );
      ctx.fillStyle = "black";
      continue;
    }
    ctx.drawImage(
      image,
      r.left - origin.left,
      r.top - origin.top,
      r.width,
      r.height,
    );
  }
  if (snow.src) {
    const r = frame.getBoundingClientRect();
    ctx.fillStyle = ctx.createPattern(snow, "repeat")!;
    ctx.fillRect(r.left - origin.left, r.top - origin.top, r.width, r.height);
  }
  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.trim()) drawText(ctx, node, origin);
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))),
      "image/png",
    ),
  );
}
