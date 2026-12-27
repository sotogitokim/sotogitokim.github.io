import { adminToken } from "./auth";
import { callFunction } from "../shared/functions";

type Upload = { type: "welcome"; days: 7 | 14 | 30; caption: string };
export async function uploadImage(image: Blob, options: Upload) {
  const res = await callFunction("upload-image", image, await adminToken(), {
    "Content-Type": image.type,
    "X-Image-Type": options.type,
    "X-Days": String(options.days),
    "X-Caption": btoa(
      String.fromCharCode(...new TextEncoder().encode(options.caption)),
    ),
  });
  if (!res.ok) throw new Error(String(res.status));
  const result = await res.json();
  if (!result.token || !result.key) throw new Error("upload");
  return result as { token: string; key: string; expires: number };
}
export async function deleteImage(type: Upload["type"], key: string) {
  const res = await callFunction(
    "delete-image",
    JSON.stringify({ type, key }),
    await adminToken(),
    { "Content-Type": "application/json" },
  );
  if (!res.ok) throw new Error(String(res.status));
}
