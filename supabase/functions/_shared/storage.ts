import { AwsClient } from "npm:aws4fetch@1.0.20";
import { env, Failure } from "./http.ts";

const policies = {
  welcome: {
    secret: "R2_WELCOME_BUCKET",
    active: true,
    days: [7, 14, 30] as number[],
  },
  members: { secret: "R2_MEMBERS_BUCKET", active: false, days: [] as number[] },
};
type Kind = keyof typeof policies;
export function kindOf(value: unknown): Kind {
  if (value !== "welcome" && value !== "members") {
    throw new Failure(400, "type");
  }
  if (!policies[value].active) throw new Failure(403, "disabled");
  return value;
}
export function retention(kind: Kind, value: string | null) {
  if (!policies[kind].days.length) {
    if (value !== null) throw new Failure(400, "days");
    return null;
  }
  const days = policies[kind].days.find((d) => String(d) === value);
  if (!days) throw new Failure(400, "days");
  return days;
}
export function objectKey(days: number | null) {
  return (days === null ? "" : days + "days/") + crypto.randomUUID() + ".jpg";
}
export function validKey(kind: Kind, key: unknown): key is string {
  if (typeof key !== "string") return false;
  const match =
    /^(?:(\d+)days\/)?[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.jpg$/
      .exec(key);
  if (!match) return false;
  const allowed = policies[kind].days;
  return allowed.length
    ? allowed.some((d) => String(d) === match[1])
    : match[1] === undefined;
}

export async function r2(
  kind: Kind,
  key: string,
  method: "PUT" | "GET" | "DELETE",
  options: {
    body?: Uint8Array<ArrayBuffer>;
    caption?: string;
    revisions?: boolean;
    etag?: string;
  } = {},
) {
  const { body, caption, revisions, etag } = options;
  if (!policies[kind].active || !validKey(kind, key)) {
    throw new Failure(400, "object");
  }
  const { client, base } = bucketClient(policies[kind].secret);
  const response = await client.fetch(
    `${base}/${key}${
      revisions ? ".captions.json" : ""
    }`,
    {
      method,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: method === "PUT"
        ? revisions
          ? {
            "Content-Type": "application/json",
            "Cache-Control": "private, no-store",
            ...(etag ? { "If-Match": etag } : { "If-None-Match": "*" }),
          }
          : {
            "Content-Type": "image/jpeg",
            "Cache-Control": "private, no-store",
            "x-amz-meta-caption": caption || "-",
          }
        : {},
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    if (method === "GET" && response.status === 404) {
      throw new Failure(410, "gone");
    }
    if (response.status === 412) throw new Failure(409, "conflict");
    throw new Failure(502, "storage");
  }
  return response;
}

export function bucketClient(secret: string) {
  const account = env("R2_ACCOUNT_ID"), bucket = env(secret);
  if (!/^[a-f0-9]{32}$/i.test(account) || !/^[-a-z0-9]{3,63}$/.test(bucket)) {
    throw new Failure(503, "configuration");
  }
  const client = new AwsClient({
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    region: "auto",
    service: "s3",
    retries: 1,
  });
  return { client, base: `https://${account}.r2.cloudflarestorage.com/${bucket}` };
}
