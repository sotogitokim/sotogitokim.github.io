import { exportJWK, generateKeyPair, SignJWT } from "npm:jose@6.1.3";
import { adminEndpoint } from "../functions/_shared/auth.ts";
import { verifyRead } from "../functions/calendar/read-auth.ts";

Deno.test("calendar verifies signed reads, caches keys and keeps live checks for writes", async () => {
  const base = "https://test.invalid";
  const issuer = base + "/auth/v1";
  const settings = {
    SUPABASE_URL: base,
    SUPABASE_ANON_KEY: "test",
    ADMIN_USER_ID: "admin",
  };
  const saved = Object.keys(settings).map((k) => [k, Deno.env.get(k)] as const);
  const original = globalThis.fetch;
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...await exportJWK(publicKey), alg: "ES256", kid: "test" };
  const sign = (claims = {}, key = privateKey) =>
    new SignJWT({
      iss: issuer,
      aud: "authenticated",
      sub: "admin",
      role: "authenticated",
      is_anonymous: false,
      exp: Math.floor(Date.now() / 1000) + 300,
      ...claims,
    }).setProtectedHeader({ alg: "ES256", kid: "test" }).sign(key);
  let keys = 0, live = 0, runs = 0;
  const api = adminEndpoint(() => {
    runs++;
    return Response.json([]);
  }, verifyRead);
  async function check(op: string, token: string, expected: number) {
    const response = await api(
      new Request(base + "?op=" + op, {
        method: "POST",
        headers: { authorization: "Bearer " + token },
      }),
    );
    if (response.status !== expected) throw Error(op + " " + response.status);
  }
  try {
    for (const [key, value] of Object.entries(settings)) {
      Deno.env.set(key, value);
    }
    globalThis.fetch = (input) => {
      if (String(input) === issuer + "/.well-known/jwks.json") {
        keys++;
        return Promise.resolve(Response.json({ keys: [jwk] }));
      }
      if (String(input) !== issuer + "/user") throw Error("unexpected request");
      live++;
      return Promise.resolve(new Response(null, { status: 401 }));
    };
    const cors = await api(new Request(base, { method: "OPTIONS" }));
    if (cors.headers.get("Access-Control-Max-Age") !== "600") {
      throw Error("CORS");
    }
    const token = await sign();
    await check("month", token, 200);
    await check("stats", token, 200);
    await check("month", await sign({ exp: 1 }), 401);
    await check("month", await sign({ iss: "https://other.invalid" }), 401);
    await check("month", await sign({ aud: "other" }), 401);
    await check("month", await sign({ sub: "guest" }), 403);
    await check("month", await sign({ role: "anon" }), 403);
    await check("month", await sign({ is_anonymous: true }), 403);
    const other = await generateKeyPair("ES256");
    await check("month", await sign({}, other.privateKey), 401);
    await check("detail", token, 401);
    await check("save", token, 401);
    await check("delete", token, 401);
    const legacy = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
      .sign(crypto.getRandomValues(new Uint8Array(32)));
    await check("stats", legacy, 401);
    if (keys !== 1 || live !== 4 || runs !== 2) {
      throw Error(JSON.stringify({ keys, live, runs }));
    }
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of saved) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
