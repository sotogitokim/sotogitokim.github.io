// 4:3 grayscale thumbnails, eight shades packed into three bits per pixel.
export const pixelPrefix = "data:image/x-club-pixels;base64,";
export const pixelWidths = [48, 40, 32, 24, 16];

export function packPixels(rgba: Uint8ClampedArray) {
  let bytes = "",
    bits = 0,
    count = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    bits = (bits << 3) | Math.round((rgba[i] * 7) / 255);
    count += 3;
    if (count >= 8) {
      count -= 8;
      bytes += String.fromCharCode((bits >>> count) & 255);
    }
  }
  return pixelPrefix + btoa(bytes);
}

export function pixelWidth(payload: string) {
  return pixelWidths.find((w) => payload.length === (w * w * 3) / 8);
}

export function displaySource(photo: string) {
  if (!photo.startsWith(pixelPrefix)) return photo;
  const payload = photo.slice(pixelPrefix.length);
  const width = pixelWidth(payload)!;
  const bytes = atob(payload);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = (width * 3) / 4;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(width, canvas.height);
  for (let i = 0; i < image.data.length / 4; i++) {
    const offset = Math.floor((i * 3) / 8);
    const pair = (bytes.charCodeAt(offset) << 8) | bytes.charCodeAt(offset + 1);
    const shade = (pair >>> (13 - ((i * 3) % 8))) & 7;
    image.data.fill((shade * 255) / 7, i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
