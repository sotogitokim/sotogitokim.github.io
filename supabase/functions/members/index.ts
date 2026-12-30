import { adminEndpoint } from "../_shared/auth.ts";
import { endpoint, env, Failure, bytes } from "../_shared/http.ts";
import { cleanImage, maxBytes } from "../_shared/image.ts";
import { bucketClient, objectKey, validKey } from "../_shared/storage.ts";

const opOf = (req: Request) => new URL(req.url).searchParams.get("op");
async function db(path: string, body?: object) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(env("SUPABASE_URL") + "/rest/v1/" + path, {
    headers: {
      apikey: key,
      authorization: "Bearer " + key,
      "content-type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
}
function imageStore() {
  const { base, client } = bucketClient("R2_MEMBERS_BUCKET");
  function url(key: string) {
    if (!validKey("members", key)) throw new Failure(400, "image");
    return base + "/" + key;
  }
  return {
    async sign(key: string) {
      const signed = await client.sign(url(key) + "?X-Amz-Expires=3600", {
        method: "GET",
        aws: { signQuery: true },
      });
      return signed.url;
    },
    async write(key: string, body?: Uint8Array<ArrayBuffer>) {
      const r = await client.fetch(url(key), {
        method: body ? "PUT" : "DELETE",
        body,
        headers: body
          ? {
              "Content-Type": "image/jpeg",
              "Cache-Control": "private,max-age=3600",
            }
          : {},
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw new Failure(502, "storage");
    },
  };
}
async function list(admin: boolean) {
  const res = await db(
    "club_members?order=sort_order,serial_number&" +
      (admin ? "select=id,status,updated_at," : "status=eq.PUBLISHED&select=") +
      "serial_number,name,image_key",
  );
  if (!res.ok) throw new Failure(502, "database");
  const store = imageStore();
  const rows = await res.json();
  return Response.json(
    await Promise.all(
      rows.map(async ({ image_key, ...row }: { image_key: string }) => ({
        ...row,
        image: await store.sign(image_key),
      })),
    ),
  );
}
async function detail(req: Request, admin: boolean) {
  const serial = new URL(req.url).searchParams.get("serial") ?? "";
  if (!/^\d{5}$/.test(serial)) throw new Failure(400, "serial");
  const res = await db(
    "club_members?serial_number=eq." +
      serial +
      (admin
        ? "&select=birth_date,updated_at,"
        : "&status=eq.PUBLISHED&select=") +
      "minimum_length," +
      (admin
        ? "description,description_en"
        : new URL(req.url).searchParams.get("lang") === "en"
          ? "description:description_en"
          : "description"),
  );
  if (!res.ok) throw new Failure(502, "database");
  const [row] = await res.json();
  if (!row) throw new Failure(404, "missing");
  return Response.json(row);
}
const manage = adminEndpoint(async (req) => {
  const op = opOf(req);
  if (op === "adminList") return list(true);
  if (op === "adminDetail") return detail(req, true);
  if (!op || !["save", "delete", "order"].includes(op))
    throw new Failure(400, "invalid");
  const payload = await bytes(req, maxBytes + 1024 * 1024);
  const form = await new Response(payload, {
    headers: { "content-type": req.headers.get("content-type") ?? "" },
  }).formData();
  const data = JSON.parse(String(form.get("data")));
  delete data.image_key;
  const file = form.get("file");
  const store = imageStore();
  if (op === "save" && file instanceof File) {
    if (file.size > maxBytes) throw new Failure(413, "size");
    const body = cleanImage(new Uint8Array(await file.arrayBuffer()));
    data.image_key = objectKey(null);
    await store.write(data.image_key, body);
  }
  const res = await db("rpc/ed_member_edit", { op, data });
  if (!res.ok) {
    const error = await res.json();
    // Only discard a new image on a confirmed DB rejection.
    if (data.image_key && res.status < 500) await store.write(data.image_key);
    throw new Failure(
      409,
      error.code === "23505"
        ? "duplicate"
        : error.message === "stale"
          ? "stale"
          : "invalid",
    );
  }
  const result = await res.json();
  let cleanup = false;
  if (result.remove)
    try {
      await store.write(result.remove);
    } catch {
      cleanup = true;
      console.error("Member image cleanup failed", result.remove);
    }
  return Response.json({ cleanup });
});
const read = endpoint((req) =>
  opOf(req) === "list" ? list(false) : detail(req, false),
);
Deno.serve((req) =>
  ["list", "detail"].includes(opOf(req) ?? "") ? read(req) : manage(req),
);
