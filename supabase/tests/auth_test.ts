import { adminEndpoint } from "../functions/_shared/auth.ts";
Deno.test("admin endpoint checks Auth and user id before executing", async () => {
  const original = globalThis.fetch;
  const settings = {
    SUPABASE_URL: "https://test.invalid",
    SUPABASE_ANON_KEY: "fake",
    ADMIN_USER_ID: "admin",
  };
  const saved = Object.keys(settings).map((k) => [k, Deno.env.get(k)] as const);
  try {
    for (const [k, v] of Object.entries(settings)) Deno.env.set(k, v);
    globalThis.fetch = (_url, init) => {
      const token = new Headers(init?.headers).get("authorization");
      if (token === "Bearer unavailable") {
        return Promise.resolve(new Response(null, { status: 503 }));
      }
      return Promise.resolve(
        token === "Bearer invalid"
          ? new Response(null, { status: 401 })
          : Response.json({ id: token?.slice(7) }),
      );
    };
    let runs = 0;
    const api = adminEndpoint(() => {
      runs++;
      return Response.json({ admin: true });
    });
    for (
      const [token, status] of Object.entries({
        "": 401,
        invalid: 401,
        unavailable: 503,
        guest: 403,
        admin: 200,
      })
    ) {
      const res = await api(
        new Request("https://example.org", {
          method: "POST",
          headers: token ? { authorization: "Bearer " + token } : {},
        }),
      );
      if (res.status !== status) throw Error("unexpected auth status");
    }
    if (runs !== 1) throw Error("wrong execution count");
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of saved) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});
