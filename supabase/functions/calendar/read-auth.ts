import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  errors,
  jwtVerify,
} from "npm:jose@6.1.3";
import { env, Failure } from "../_shared/http.ts";

// Only public signing keys are cached. Never cache tokens or customer data.
let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

export async function verifyRead(req: Request, token: string) {
  const op = new URL(req.url).searchParams.get("op");
  if (op !== "month" && op !== "stats") return false;
  const issuer = env("SUPABASE_URL") + "/auth/v1";
  const admin = env("ADMIN_USER_ID");
  try {
    // The header only selects a verifier. HS256 stays on /auth/v1/user.
    const { alg } = decodeProtectedHeader(token);
    if (alg === "HS256") return false;
    keys ??= createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"));
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: "authenticated",
      algorithms: ["ES256", "RS256"],
      requiredClaims: ["exp", "sub"],
    });
    if (
      payload.sub !== admin || payload.role !== "authenticated" ||
      payload.is_anonymous !== false
    ) throw new Failure(403, "forbidden");
    return true;
  } catch (error) {
    if (error instanceof Failure) throw error;
    if (
      error instanceof errors.JWKSNoMatchingKey ||
      error instanceof errors.JWKSTimeout ||
      !(error instanceof errors.JOSEError)
    ) return false; // Key rotation or outage: require live verification.
    throw new Failure(401, "unauthorized");
  }
}
