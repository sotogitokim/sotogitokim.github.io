import { adminEndpoint } from "./auth.ts";
import { bytes, Failure } from "./http.ts";
import { kindOf, objectKey, r2, retention } from "./storage.ts";
import { signImage } from "./token.ts";
import { revise } from "./captions.ts";
import { uploadBody } from "./image.ts";

export const upload = adminEndpoint(async (req) => {
  const kind = kindOf(req.headers.get("x-image-type"));
  const days = retention(kind, req.headers.get("x-days"));
  const caption = req.headers.get("x-caption") ?? "";
  if (caption.length > 960 || !/^[A-Za-z0-9+/]*={0,2}$/.test(caption)) {
    throw new Failure(400, "caption");
  }
  try {
    const value = new TextDecoder("utf8", { fatal: true }).decode(
      Uint8Array.from(atob(caption), (c) => c.charCodeAt(0)),
    );
    if (value.length > 240) throw new Error();
  } catch {
    throw new Failure(400, "caption");
  }
  if (kind === "welcome" && req.headers.get("content-type") === "text/plain") {
    return revise(
      new TextDecoder().decode(await bytes(req, 900)),
      caption,
      days,
    );
  }
  const image = await uploadBody(req);
  const key = objectKey(days);
  const expires = days ? Math.floor(Date.now() / 1000) + days * 86400 : null;
  const token = expires ? await signImage(key, expires) : null;
  await r2(kind, key, "PUT", { body: image, caption });
  return Response.json({ key, token, expires });
});
