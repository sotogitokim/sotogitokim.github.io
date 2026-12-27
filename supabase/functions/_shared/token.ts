import { errors, jwtVerify, SignJWT } from "npm:jose@6.1.3";
import { env, Failure } from "./http.ts";
import { validKey } from "./storage.ts";
const audience = "everything-club-welcome";
function secret() {
  const bytes = new TextEncoder().encode(env("WELCOME_SHARE_SECRET"));
  if (bytes.length < 32) throw new Failure(503, "configuration");
  return bytes;
}
export function signImage(key: string, expires: number, revision?: string) {
  return new SignJWT({ key, revision }).setProtectedHeader({ alg: "HS256" })
    .setAudience(
      audience,
    ).setExpirationTime(expires).sign(secret());
}
export async function verifyImage(token: string) {
  const signingKey = secret();
  try {
    const { payload } = await jwtVerify(token, signingKey, {
      audience,
      algorithms: ["HS256"],
      requiredClaims: ["exp", "key"],
    });
    if (!validKey("welcome", payload.key)) throw new Error();
    const revision = payload.revision;
    if (
      revision !== undefined &&
      (typeof revision !== "string" || !/^[a-f0-9-]{36}$/.test(revision))
    ) throw new Error();
    return { key: payload.key, expires: payload.exp!, revision };
  } catch (err) {
    if (err instanceof errors.JWTExpired) throw new Failure(410, "expired");
    throw new Failure(403, "invalid");
  }
}
