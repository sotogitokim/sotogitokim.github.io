import { maxImageLength } from "../shared/club-card";
export const presets = [
  { label: "기본", width: 480, qualities: [0.74, 0.5, 0.32], limit: 7200 },
  { label: "고화질", width: 720, qualities: [0.85, 0.72], limit: 32000 },
  {
    label: "최고 화질",
    width: 960,
    qualities: [0.95, 0.88],
    limit: maxImageLength,
  },
];

export async function compress(source: File, preset: (typeof presets)[number]) {
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    for (const width of [960, 720, 600, 480, 360, 280, 216, 160, 120, 80]) {
      if (width > preset.width) continue;
      canvas.width = width;
      canvas.height = (width * 3) / 4;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, width, canvas.height);
      for (const quality of preset.qualities) {
        let photo = canvas.toDataURL("image/webp", quality);
        if (!photo.startsWith("data:image/webp;"))
          photo = canvas.toDataURL("image/jpeg", quality);
        if (photo.length <= preset.limit) return photo;
      }
    }
    throw new Error();
  } finally {
    URL.revokeObjectURL(url);
  }
}
