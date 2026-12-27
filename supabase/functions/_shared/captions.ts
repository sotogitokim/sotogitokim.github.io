import { Failure } from "./http.ts";
import { r2 } from "./storage.ts";
import { signImage, verifyImage } from "./token.ts";

async function versions(key: string) {
  const res = await r2("welcome", key, "GET", { revisions: true });
  const captions: Record<string, string> = await res.json();
  return { captions, etag: res.headers.get("etag") ?? undefined };
}

export async function readCaption(key: string, revision: string) {
  const { captions } = await versions(key);
  if (!Object.hasOwn(captions, revision)) throw new Failure(410, "gone");
  return captions[revision];
}

// Only edited links use the companion file. Keep the original JPEG and expiry.
export async function revise(
  token: string,
  caption: string,
  days: number | null,
) {
  const { key, expires } = await verifyImage(token);
  if (!key.startsWith(days + "days/")) throw new Failure(400, "days");
  let previous;
  try {
    previous = await versions(key);
  } catch (error) {
    if (!(error instanceof Failure && error.status === 410)) throw error;
  }
  const revision = crypto.randomUUID();
  const captions = { ...previous?.captions, [revision]: caption };
  const body = new TextEncoder().encode(JSON.stringify(captions));
  if (body.length > 128 * 1024) throw new Failure(409, "revision_limit");
  const next = await signImage(key, expires, revision);
  await r2("welcome", key, "PUT", {
    body,
    revisions: true,
    etag: previous?.etag,
  });
  return Response.json({ key, expires, token: next });
}
