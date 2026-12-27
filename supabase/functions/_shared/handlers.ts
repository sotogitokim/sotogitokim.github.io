import { adminEndpoint } from "./auth.ts";
import { bytes, endpoint, Failure } from "./http.ts";
import { kindOf, r2, validKey } from "./storage.ts";
import { readCaption } from "./captions.ts";
import { verifyImage } from "./token.ts";

export const remove = adminEndpoint(async (req) => {
  let input;
  try {
    input = JSON.parse(new TextDecoder().decode(await bytes(req, 1024)));
  } catch {
    throw new Failure(400, "invalid");
  }
  const kind = kindOf(input?.type);
  if (!validKey(kind, input.key)) throw new Failure(400, "object");
  await r2(kind, input.key, "DELETE");
  if (kind === "welcome" && input.revised === true) {
    await r2(kind, input.key, "DELETE", { revisions: true });
  }
  return Response.json({ deleted: true });
});

export const welcome = endpoint(async (req) => {
  const token = new TextDecoder().decode(await bytes(req, 900));
  const { key, expires, revision } = await verifyImage(token);
  const override = revision ? await readCaption(key, revision) : undefined;
  const response = await r2("welcome", key, "GET");
  const caption = override ?? response.headers.get("x-amz-meta-caption");
  return new Response(response.body, {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Expires": String(expires),
      "X-Caption": caption && caption !== "-" ? caption : "",
    },
  });
});
