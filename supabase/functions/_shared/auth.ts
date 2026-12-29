import { endpoint, env, Failure } from "./http.ts";

export function adminEndpoint(
  handler: (req: Request) => Response | Promise<Response>,
  verifyRead?: (req: Request, token: string) => Promise<boolean>,
) {
  return endpoint(async (req) => {
    const authorization = req.headers.get("authorization") ?? "";
    if (!/^Bearer \S+$/i.test(authorization)) {
      throw new Failure(401, "unauthorized");
    }
    if (verifyRead && await verifyRead(req, authorization.slice(7))) {
      return handler(req);
    }
    // Writes and legacy signing keys always require live Auth verification.
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const apikey = keys.default || Object.values(keys)[0] ||
      env("SUPABASE_ANON_KEY");
    const verified = await fetch(env("SUPABASE_URL") + "/auth/v1/user", {
      headers: { authorization, apikey },
      redirect: "error",
    });
    if (verified.status === 429 || verified.status >= 500) {
      throw new Failure(503, "auth_unavailable");
    }
    if (!verified.ok) throw new Failure(401, "unauthorized");
    const user = await verified.json();
    if (user.id !== env("ADMIN_USER_ID") || user.is_anonymous) {
      throw new Failure(403, "forbidden");
    }
    return handler(req);
  });
}
