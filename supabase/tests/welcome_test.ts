import { upload } from "../functions/_shared/upload.ts";
import jpeg from "npm:jpeg-js@0.4.4";
import { remove, welcome } from "../functions/_shared/handlers.ts";
import { signImage } from "../functions/_shared/token.ts";
import { maxBytes } from "../functions/_shared/image.ts";
function assert(value: unknown, message = "check failed"): asserts value {
  if (!value) throw new Error(message);
}
const base = "https://test.invalid";
function request(body: BodyInit, headers: Record<string, string> = {}) {
  return new Request(base, { method: "POST", body, headers });
}
Deno.test("private welcome upload, read, expiry, deletion and rejection", async () => {
  const env = {
    SUPABASE_URL: base,
    SUPABASE_ANON_KEY: "test",
    ADMIN_USER_ID: "admin",
    R2_ACCOUNT_ID: "a".repeat(32),
    R2_SECRET_ACCESS_KEY: "test",
    R2_ACCESS_KEY_ID: "test",
    R2_WELCOME_BUCKET: "test-welcome",
    WELCOME_SHARE_SECRET: crypto.randomUUID(),
  };
  const saved = Object.keys(env).map((k) => [k, Deno.env.get(k)] as const);
  const original = globalThis.fetch;
  const objects = new Map<string, { bytes: ArrayBuffer; caption: string }>();
  try {
    for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      if (req.url === base + "/auth/v1/user") {
        return Response.json({
          id: req.headers.get("authorization") === "Bearer test"
            ? "admin"
            : "other",
        });
      }
      assert(
        req.url.startsWith(
          "https://" + env.R2_ACCOUNT_ID +
            ".r2.cloudflarestorage.com/test-welcome/",
        ),
      );
      assert(req.headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256"));
      if (req.method === "PUT") {
        if (req.url.endsWith(".json")) {
          assert(
            objects.has(req.url)
              ? req.headers.get("if-match") === '"etag"'
              : req.headers.get("if-none-match") === "*",
          );
        }
        objects.set(req.url, {
          bytes: await req.arrayBuffer(),
          caption: req.headers.get("x-amz-meta-caption")!,
        });
      }
      if (req.method === "DELETE") objects.delete(req.url);
      if (req.method !== "GET") return new Response(null);
      const obj = objects.get(req.url);
      return obj
        ? new Response(obj.bytes, {
          headers: { etag: '"etag"', "x-amz-meta-caption": obj.caption || "" },
        })
        : new Response(null, { status: 404 });
    };
    const caption = btoa("test");
    const headers = {
      authorization: "Bearer test",
      "content-type": "image/jpeg",
      "x-image-type": "welcome",
      "x-days": "14",
      "x-caption": caption,
    };
    const jpg =
      jpeg.encode({ data: new Uint8Array(64 * 4), width: 8, height: 8 }, 90)
        .data;
    const data = new Uint8Array([
      ...jpg.slice(0, 2),
      255,
      225,
      0,
      8,
      69,
      120,
      105,
      102,
      0,
      0,
      ...jpg.slice(2),
    ]);
    assert((await upload(request(data))).status === 401);
    assert(
      (await remove(request("{}", { authorization: "Bearer other" })))
        .status === 403,
    );
    for (
      const overrides of [
        { "x-image-type": "members" },
        { "x-image-type": "custom" },
        { "x-days": "8" },
        { "content-type": "image/png" },
      ]
    ) {
      assert(!(await upload(request(data, { ...headers, ...overrides }))).ok);
    }
    assert((await upload(request("bad", headers))).status === 400);
    assert(
      (await upload(request(new Uint8Array(maxBytes + 1), headers))).status ===
        413,
    );
    assert(objects.size === 0);
    for (const days of [7, 14, 30]) {
      const posted = await upload(
        request(data, { ...headers, "x-days": String(days) }),
      );
      assert(posted.ok, "upload status " + posted.status);
      const { token, key, expires } = await posted.json();
      assert(key.startsWith(days + "days/") && token.length < 800);
      assert(Math.abs(expires - Date.now() / 1000 - days * 86400) < 5);
      const get = () => welcome(request(token));
      const res = await get();
      assert(res.ok && res.headers.get("cache-control")?.includes("no-store"));
      assert(res.headers.get("x-caption") === caption);
      assert(res.headers.get("x-expires") === String(expires));
      const edit = (token: string, text: string, period = days) =>
        upload(request(token, {
          ...headers,
          "content-type": "text/plain",
          "x-caption": btoa(text),
          "x-days": String(period),
        }));
      assert((await edit(token, "bad", days === 7 ? 14 : 7)).status === 400);
      assert((await edit(token + "x", "bad")).status === 403);
      assert((await edit(await signImage(key, 1), "bad")).status === 410);
      const changed = await (await edit(token, "second")).json();
      assert(
        changed.key === key && changed.expires === expires &&
          changed.token !== token,
      );
      const cleared = await (await edit(changed.token, "")).json();
      assert(
        (await welcome(request(cleared.token))).headers.get("x-caption") === "",
      );
      assert(
        (await welcome(request(changed.token))).headers.get("x-caption") ===
          btoa("second"),
      );
      assert((await get()).headers.get("x-caption") === caption);
      assert(
        [...objects.keys()].filter((k) => k.endsWith(".jpg")).length === 1,
      );
      const received = new Uint8Array(await res.arrayBuffer());
      assert(!new TextDecoder().decode(received).includes("Exif"));
      assert(jpeg.decode(received, { useTArray: true }).width === 8);
      assert((await welcome(request(token + "z"))).status === 403);
      assert((await welcome(request(await signImage(key, 1)))).status === 410);
      assert(
        (await remove(
          request(
            JSON.stringify({ type: "welcome", key: "../../test" }),
            headers,
          ),
        )).status === 400,
      );
      assert(
        (await remove(
          request(
            JSON.stringify({ type: "welcome", key, revised: true }),
            headers,
          ),
        )).ok,
      );
      assert((await get()).status === 410);
      assert((await welcome(request(changed.token))).status === 410);
      assert(objects.size === 0);
    }
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of saved) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});
