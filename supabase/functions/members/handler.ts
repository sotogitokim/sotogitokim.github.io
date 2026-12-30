import { adminEndpoint } from "../_shared/auth.ts";
import { bytes, endpoint, env, Failure } from "../_shared/http.ts";
import { cleanImage, maxBytes } from "../_shared/image.ts";
import { bucketClient, objectKey, validKey } from "../_shared/storage.ts";

const opOf = (req: Request) => new URL(req.url).searchParams.get("op");
async function db(path: string, body?: object, method = body ? "POST" : "GET") {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(env("SUPABASE_URL") + "/rest/v1/" + path, {
    headers: {
      apikey: key,
      authorization: "Bearer " + key,
      "content-type": "application/json",
    },
    method,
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
type ImageRow = { image_key: string; serial_number: string; name: string };
async function signRows(rows: ImageRow[]) {
  const store = imageStore();
  return Promise.all(
    rows.map(async ({ image_key, ...row }) => ({
      ...row,
      image: await store.sign(image_key),
    })),
  );
}
async function list(req: Request, admin: boolean) {
  const params = new URL(req.url).searchParams;
  const paged = params.has("offset");
  const offset = Number(params.get("offset"));
  const search = params.get("search") ?? "";
  if (
    !Number.isSafeInteger(offset) || offset < 0 || !/^\d{0,5}$/.test(search)
  ) throw new Failure(400, "invalid");
  const size = admin ? 400 : 80;
  const path = "club_members?order=sort_order,serial_number&" +
    (admin ? "select=id,status,updated_at," : "status=eq.PUBLISHED&select=") +
    "serial_number,name,image_key" +
    (paged ? "&offset=" + offset + "&limit=" + (size + 1) : "") +
    (search ? "&serial_number=like.*" + search + "*" : "");
  const res = await db(path);
  if (!res.ok) throw new Failure(502, "database");
  const rows: ImageRow[] = await res.json();
  if (!paged) return Response.json(await signRows(rows));
  return Response.json({
    rows: await signRows(rows.slice(0, size)),
    more: rows.length > size,
  });
}
async function renew(req: Request, admin: boolean) {
  const payload = await bytes(req, 2048);
  let serials;
  try {
    serials = JSON.parse(new TextDecoder().decode(payload));
  } catch {
    throw new Failure(400, "invalid");
  }
  if (
    !Array.isArray(serials) || !serials.length || serials.length > 100 ||
    serials.some((n) => typeof n !== "string" || !/^\d{5}$/.test(n))
  ) throw new Failure(400, "invalid");
  const res = await db(
    "club_members?select=serial_number,image_key&serial_number=in.(" +
      serials.join(",") + ")" + (admin ? "" : "&status=eq.PUBLISHED"),
  );
  if (!res.ok) throw new Failure(502, "database");
  return Response.json(await signRows(await res.json()));
}
async function detail(req: Request, admin: boolean) {
  const params = new URL(req.url).searchParams;
  const serial = params.get("serial") ?? "";
  const full = !admin && params.has("full");
  if (!/^\d{5}$/.test(serial)) throw new Failure(400, "serial");
  const res = await db(
    "club_members?serial_number=eq." +
      serial +
      (admin
        ? "&select=birth_date,updated_at,"
        : "&status=eq.PUBLISHED&select=") +
      (full ? "serial_number,name,image_key," : "") + "minimum_length," +
      (admin
        ? "description,description_en"
        : new URL(req.url).searchParams.get("lang") === "en"
        ? "description:description_en"
        : "description"),
  );
  if (!res.ok) throw new Failure(502, "database");
  const [row] = await res.json();
  if (!row) throw new Failure(404, "missing");
  return Response.json(full ? (await signRows([row]))[0] : row);
}
// A lost response or failed R2 DELETE leaves the key queued for manual retry.
async function removeImages(keys: string[]) {
  if (!keys.length) return true;
  const store = imageStore();
  const removed: string[] = [];
  for (let i = 0; i < keys.length; i += 3) {
    await Promise.all(
      keys.slice(i, i + 3).map(async (key) => {
        try {
          await store.write(key);
          removed.push(key);
        } catch { /* keep queued */ }
      }),
    );
  }
  if (!removed.length) return false;
  const ack = await db(
    "member_image_cleanup?object_key=in.(" + removed.join(",") + ")",
    undefined,
    "DELETE",
  ).catch(() => null);
  return !!ack?.ok && removed.length === keys.length;
}
const manage = adminEndpoint(async (req) => {
  const op = opOf(req);
  if (op === "adminList") return list(req, true);
  if (op === "adminImages") return renew(req, true);
  if (op === "retry") {
    const res = await db("rpc/ed_member_cleanup", {});
    if (!res.ok) throw new Failure(502, "database");
    const keys: string[] = await res.json();
    return Response.json({
      cleanup: !(await removeImages(keys)),
      count: keys.length,
    });
  }
  if (op === "adminDetail") return detail(req, true);
  if (!op || !["save", "delete", "order"].includes(op)) {
    throw new Failure(400, "invalid");
  }
  const payload = await bytes(req, maxBytes + 1024 * 1024);
  const form = await new Response(payload, {
    headers: { "content-type": req.headers.get("content-type") ?? "" },
  }).formData();
  const data = JSON.parse(String(form.get("data")));
  delete data.image_key;
  delete data.staged;
  const file = form.get("file");
  const store = op === "save" && file instanceof File ? imageStore() : null;
  if (store && file instanceof File) {
    if (file.size > maxBytes) throw new Failure(413, "size");
    const body = cleanImage(new Uint8Array(await file.arrayBuffer()));
    data.image_key = objectKey(null);
    data.staged = true;
    const stage = await db("member_image_cleanup", {
      object_key: data.image_key,
      retry_after: new Date(Date.now() + 600000).toISOString(),
    });
    if (!stage.ok) throw new Failure(502, "database");
    await store.write(data.image_key, body);
  }
  const res = await db("rpc/ed_member_edit", { op, data });
  if (!res.ok) {
    const error = await res.json();
    // Only discard a new image on a confirmed DB rejection.
    if (data.image_key && res.status < 500) {
      await removeImages([data.image_key]);
    }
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
  const cleanup = result.remove
    ? !(await removeImages([result.remove]))
    : false;
  if (store && result.saved && data.image_key) {
    result.saved.image = await store.sign(data.image_key);
  }
  return Response.json({
    cleanup,
    saved: result.saved,
    versions: result.versions,
  });
});
const read = endpoint((req) => {
  const op = opOf(req);
  if (op === "list") return list(req, false);
  if (op === "images") return renew(req, false);
  return detail(req, false);
});
export function members(req: Request) {
  return ["list", "detail", "images"].includes(opOf(req) ?? "")
    ? read(req)
    : manage(req);
}
