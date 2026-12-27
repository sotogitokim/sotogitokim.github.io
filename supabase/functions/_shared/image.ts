import { PhotonImage } from "npm:@cf-wasm/photon@0.4.2/node";
import { bytes, Failure } from "./http.ts";

export const maxBytes = 8 * 1024 * 1024;

// Browser canvas emits baseline JPEG. Keep only codec segments and a single
// entropy scan. Drop APP0–APP15 (EXIF/GPS/XMP/ICC), comments and trailers.
export function cleanImage(data: Uint8Array) {
  const bad = () => new Failure(400, "image");
  if (data[0] !== 255 || data[1] !== 216) throw bad();
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const output = new Uint8Array(data.length);
  output.set([255, 216]);
  let pos = 2, write = 2, frame = false;
  while (pos + 4 <= data.length) {
    const marker = data[pos + 1];
    const end = pos + 2 + view.getUint16(pos + 2);
    if (data[pos] !== 255 || end < pos + 4 || end > data.length) throw bad();
    if (marker === 0xc0) {
      if (frame || end - pos < 11) throw bad();
      const h = view.getUint16(pos + 5), w = view.getUint16(pos + 7);
      if (!w || !h || w * h > 4608 * 3456 || Math.max(w, h) > 4608) throw bad();
      frame = true;
    }
    if ([0xc0, 0xc4, 0xdb, 0xdd, 0xda].includes(marker)) {
      output.set(data.subarray(pos, end), write);
      write += end - pos;
    } else if ((marker < 0xe0 || marker > 0xef) && marker !== 0xfe) throw bad();
    pos = end;
    if (marker !== 0xda) continue;
    if (!frame) throw bad();
    for (let i = pos; i < data.length - 1; i++) {
      if (data[i] !== 255) continue;
      const next = data[++i];
      if (next === 0 || (next >= 0xd0 && next <= 0xd7)) continue;
      if (next !== 0xd9 || i <= pos + 1) throw bad();
      output.set(data.subarray(pos, i + 1), write);
      const clean = output.subarray(0, write + i + 1 - pos);
      try {
        const decoded = PhotonImage.new_from_byteslice(clean);
        decoded.free();
      } catch {
        throw bad();
      }
      return clean;
    }
    break;
  }
  throw bad();
}
export async function uploadBody(req: Request) {
  if (req.headers.get("content-type") !== "image/jpeg") {
    throw new Failure(415, "mime");
  }
  return cleanImage(await bytes(req, maxBytes));
}
