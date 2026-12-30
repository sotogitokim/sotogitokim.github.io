import { adminEndpoint } from "../_shared/auth.ts";
import { verifyRead } from "./read-auth.ts";
import { bytes, endpoint, env, Failure } from "../_shared/http.ts";

async function rpc(op: string, data: unknown) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const schedule = op === "saveEvent" || op === "deleteEvent" ||
    (op === "month" && (data as { events?: boolean })?.events === true);
  const fn = schedule ? "ed_schedule" : op === "save" || op === "delete"
    ? "ed_calendar_write"
    : "ed_calendar";
  const res = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, data }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const { message } = await res.json().catch(() => ({}));
    if (["stale", "missing", "expired", "images"].includes(message)) {
      throw new Failure(409, message);
    }
    throw new Failure(
      res.status === 404 ? 503 : 400,
      res.status === 404 ? "migration" : "database",
    );
  }
  return res.json();
}
async function object(
  key: string,
  method: "GET" | "PUT" | "DELETE",
  body?: Uint8Array<ArrayBuffer>,
) {
  if (!/^references\/[a-f0-9-]{36}\.jpg$/.test(key)) {
    throw new Failure(400, "image");
  }
  const { bucketClient } = await import("../_shared/storage.ts");
  const { client, base } = bucketClient("R2_BOOKING_BUCKET");
  const res = await client.fetch(base + "/" + key, {
    method,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: body
      ? {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
        "If-None-Match": "*",
      }
      : {},
  });
  if (!res.ok) throw new Failure(502, "storage");
  return res;
}
async function removePhotos(month: string, selected?: string[]) {
  const keys: string[] = selected ?? await rpc("pendingPhotos", { month });
  let pending = keys.length;
  const stop = Date.now() + 32000;
  for (let i = 0; i < keys.length && Date.now() < stop; i += 6) {
    const removed: string[] = [];
    await Promise.all(
      keys.slice(i, i + 6).map(async (key) => {
        try {
          await object(key, "DELETE");
          removed.push(key);
        } catch { /* retain failed keys */ }
      }),
    );
    if (removed.length) {
      try {
        await rpc("removedPhotos", { month, keys: removed });
        pending -= removed.length;
      } catch {
        break;
      }
    }
  }
  return pending;
}
const admin = adminEndpoint(async (req) => {
  const url = new URL(req.url);
  const op = url.searchParams.get("op") || "";
  if (op === "upload") {
    const id = url.searchParams.get("id");
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) throw new Failure(400, "invalid");
    const { uploadBody } = await import("../_shared/image.ts");
    const body = await uploadBody(req);
    const key = "references/" + crypto.randomUUID() + ".jpg";
    await object(key, "PUT", body);
    try {
      return Response.json(await rpc("attach", { id, key }));
    } catch (error) {
      await object(key, "DELETE");
      throw error;
    }
  }
  if (
    ![
      "previewMonth",
      "clearMonth",
      "retryPhotos",
      "month",
      "stats",
      "save",
      "saveEvent",
      "deleteEvent",
      "detail",
      "delete",
      "image",
      "detach",
    ].includes(
      op,
    )
  ) throw new Failure(400, "invalid");
  const data = JSON.parse(
    new TextDecoder().decode(await bytes(req, 128 * 1024)),
  );
  if (op === "delete") {
    const { month, keys } = await rpc(op, data);
    return Response.json({ pending: await removePhotos(month, keys) });
  }
  if (op === "clearMonth" || op === "retryPhotos") {
    if (op === "clearMonth") await rpc(op, data);
    return Response.json({ pending: await removePhotos(data.month) });
  }
  if (op === "image" || op === "detach") {
    const key = await rpc("image", data);
    if (op === "image") {
      const res = await object(key, "GET");
      return new Response(res.body, {
        headers: { "Content-Type": "image/jpeg" },
      });
    }
    await object(key, "DELETE");
    await rpc("detach", data);
    return Response.json(true);
  }
  return Response.json(await rpc(op, data));
}, verifyRead);

// Scheduled invocation uses the project service-role token, never a browser key.
const cleanup = endpoint(async (req) => {
  if (
    req.headers.get("Authorization") !==
      "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY")
  ) throw new Failure(403, "forbidden");
  const rows = await rpc("expire", {});
  let failed = 0;
  for (const row of rows) {
    try {
      await object(row.object_key, "DELETE");
      await rpc("purged", { image: row.id });
    } catch {
      failed++;
    }
  }
  return Response.json({ processed: rows.length, failed }, {
    status: failed ? 502 : 200,
  });
});
Deno.serve((req) =>
  new URL(req.url).searchParams.get("op") === "expire"
    ? cleanup(req)
    : admin(req)
);
