export const presets = [
  { label: "옛날 디카 (VGA)", quality: 0.65, maxWidth: 640 },
  { label: "iPhone 1세대", quality: 0.8, maxWidth: 1600 },
  { label: "iPhone 4", quality: 0.85, maxWidth: 2592 },
  { label: "iPhone 5s", quality: 0.9, maxWidth: 3264, isDefault: true },
  { label: "원본 화소 수", quality: 0.95, maxWidth: null },
];

export async function preparePhoto(
  file: File,
  preset: (typeof presets)[number],
  mode: string,
) {
  if (
    !file.size ||
    file.size > 32 * 1024 * 1024 ||
    !/^image\/(jpeg|png|webp)$/.test(file.type)
  )
    throw new Error("input");
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const w = image.naturalWidth,
      h = image.naturalHeight;
    // Stretch the whole photo to the card frame before encoding it.
    const units = Math.max(1, Math.round(Math.sqrt((w * h) / 12)));
    if (preset.maxWidth === null && units > 1152)
      throw new Error("resolution");
    const size = preset.maxWidth === null ? units : Math.min(units, preset.maxWidth / 4);
    const canvas = document.createElement("canvas");
    canvas.width = 4 * size;
    canvas.height = 3 * size;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (mode === "gray") {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const a = pixels.data;
      for (let i = 0; i < a.length; i += 4) {
        const gray = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
        a[i] = a[i + 1] = a[i + 2] = gray;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size > 8 * 1024 * 1024) reject(new Error("size"));
          else resolve(blob);
        },
        "image/jpeg",
        preset.quality,
      ),
    );
  } finally {
    URL.revokeObjectURL(source);
  }
}
