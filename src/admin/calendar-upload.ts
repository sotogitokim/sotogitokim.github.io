import { request } from "./calendar-api";

async function jpeg(file: File) {
  const image = await createImageBitmap(file);
  const ratio = Math.min(
    1,
    3264 / Math.max(image.width, image.height),
    2448 / Math.min(image.width, image.height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("사진 변환 실패"))),
      "image/jpeg",
      0.9,
    ),
  );
}

// Bound simultaneous image decodes and requests on mobile.
export async function uploadPhotos(
  id: string,
  files: File[],
  progress: (finished: number) => void,
) {
  let cursor = 0,
    finished = 0;
  const failed: File[] = [];
  async function worker() {
    while (cursor < files.length) {
      const file = files[cursor++];
      try {
        await request("upload&id=" + encodeURIComponent(id), await jpeg(file));
      } catch {
        failed.push(file);
      }
      progress(++finished);
    }
  }
  await Promise.all(Array.from({ length: Math.min(files.length, 2) }, worker));
  return failed;
}
