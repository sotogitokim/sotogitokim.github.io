export const presets = [
  { label: "기본", quality: 0.9 },
  { label: "고화질", quality: 0.94 },
  { label: "최고 화질", quality: 0.97 },
];

export async function preparePhoto(file: File, quality: number, mode: string) {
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
    const scale = Math.min(
      1,
      3264 / Math.max(w, h),
      Math.sqrt((3264 * 2448) / (w * h)),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(w * scale));
    canvas.height = Math.max(1, Math.floor(h * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    if (mode === "pixel") {
      const small = document.createElement("canvas");
      small.width = Math.min(96, canvas.width);
      small.height = Math.max(1, Math.round((small.width * h) / w));
      small.getContext("2d")!.drawImage(image, 0, 0, small.width, small.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
    } else ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (mode === "gray" || mode === "pixel") {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const a = pixels.data;
      for (let i = 0; i < a.length; i += 4) {
        const gray = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
        a[i] =
          a[i + 1] =
          a[i + 2] =
            mode === "pixel" ? Math.round(gray / 36) * 36 : gray;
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
        quality,
      ),
    );
  } finally {
    URL.revokeObjectURL(source);
  }
}
