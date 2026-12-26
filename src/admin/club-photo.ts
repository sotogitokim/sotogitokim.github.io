import { packPixels, pixelWidths } from "../shared/club-pixels";

export const presets = [
  { label: "기본", width: 480, quality: 0.74 },
  { label: "고화질", width: 720, quality: 0.85 },
  { label: "최고 화질", width: 960, quality: 0.95 },
];

// Only used for opaque, single-frame sRGB canvas output. Keep the VP8 stream intact.
function simpleWebP(photo: string) {
  const prefix = "data:image/webp;base64,";
  const raw = atob(photo.slice(prefix.length));
  if (raw.slice(12, 16) !== "VP8X") return photo;
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  for (let i = 12; i + 8 <= bytes.length;) {
    const size = view.getUint32(i + 4, true);
    const end = i + 8 + size + (size % 2);
    if (end > bytes.length) break;
    if (raw.slice(i, i + 4) === "VP8 ") {
      view.setUint32(4, 4 + end - i, true);
      return (
        prefix +
        btoa(
          "RIFF" +
            String.fromCharCode(...bytes.slice(4, 8)) +
            "WEBP" +
            raw.slice(i, end),
        )
      );
    }
    i = end;
  }
  return photo;
}

export async function compress(
  source: File,
  preset: (typeof presets)[number],
  budget: number,
  mode: string,
  signal: AbortSignal,
) {
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", {
      colorSpace: "srgb",
      willReadFrequently: true,
    })!;
    function draw(width: number) {
      canvas.width = width;
      canvas.height = (width * 3) / 4;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, width, canvas.height);
    }
    function gray() {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const a = pixels.data;
      for (let i = 0; i < a.length; i += 4)
        a[i] =
          a[i + 1] =
          a[i + 2] =
            0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
      ctx.putImageData(pixels, 0, 0);
      return a;
    }
    if (mode !== "pixel") {
      for (const width of [
        960, 720, 600, 480, 360, 280, 216, 160, 120, 96, 80, 72, 64, 56, 48,
      ]) {
        if (
          width > preset.width ||
          width > Math.max(160, Math.sqrt(budget) * 8)
        )
          continue;
        await new Promise((resolve) => setTimeout(resolve, 0));
        signal.throwIfAborted();
        draw(width);
        const modes = mode === "auto" ? ["color", "gray"] : [mode];
        for (const color of modes) {
          if (color === "gray") gray();
          for (const quality of [preset.quality, 0.55, 0.38, 0.24, 0.15]) {
            let photo = canvas.toDataURL("image/webp", quality);
            if (photo.startsWith("data:image/webp;")) photo = simpleWebP(photo);
            else photo = canvas.toDataURL("image/jpeg", quality);
            if (photo.split(",")[1].replace(/=+$/, "").length <= budget)
              return photo;
          }
        }
      }
    }
    if (mode !== "color") {
      for (const width of pixelWidths) {
        if ((width * width * 3) / 8 > budget) continue;
        draw(width);
        return packPixels(gray());
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
