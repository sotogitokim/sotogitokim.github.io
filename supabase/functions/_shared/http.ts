export class Failure extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}
export function env(key: string) {
  const value = Deno.env.get(key);
  if (!value) throw new Failure(503, "configuration");
  return value;
}
export function endpoint(handler: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    let response: Response;
    try {
      if (req.method === "OPTIONS") {
        response = new Response(null, { status: 204 });
      } else if (req.method !== "POST") throw new Failure(405, "method");
      else response = await handler(req);
    } catch (error) {
      const failure = error instanceof Failure
        ? error
        : new Failure(502, "unavailable");
      response = Response.json({ error: failure.code }, {
        status: failure.status,
      });
    }
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store, max-age=0");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    if (req.method === "OPTIONS") headers.set("Access-Control-Max-Age", "600");
    headers.set(
      "Access-Control-Allow-Headers",
      "authorization, apikey, content-type, x-image-type, x-days, x-caption",
    );
    headers.set("Access-Control-Expose-Headers", "x-caption, x-expires");
    return new Response(response.body, { status: response.status, headers });
  };
}

export async function bytes(req: Request, max: number) {
  if (Number(req.headers.get("content-length")) > max) {
    throw new Failure(413, "size");
  }
  if (!req.body) throw new Failure(400, "empty");
  const parts: Uint8Array[] = [];
  let length = 0;
  for await (const part of req.body) {
    length += part.byteLength;
    if (length > max) throw new Failure(413, "size");
    parts.push(part);
  }
  const data = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    data.set(part, offset);
    offset += part.length;
  }
  return data;
}
