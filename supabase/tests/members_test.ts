import { members } from "../functions/members/handler.ts";
import jpeg from "npm:jpeg-js@0.4.4";
import assert from "node:assert/strict";

Deno.test("member reads restrict fields, image uploads are staged, failed deletes can be retried", async () => {
  const base = "https://test.invalid";
  const env = {
    SUPABASE_URL: base,
    SUPABASE_ANON_KEY: "test",
    SUPABASE_SERVICE_ROLE_KEY: "test",
    ADMIN_USER_ID: "admin",
    R2_ACCOUNT_ID: "a".repeat(32),
    R2_SECRET_ACCESS_KEY: "test",
    R2_ACCESS_KEY_ID: "test",
    R2_MEMBERS_BUCKET: "test-members",
  };
  const saved = Object.keys(env).map((k) => [k, Deno.env.get(k)] as const);
  const original = globalThis.fetch;
  const calls: string[] = [];
  const old = crypto.randomUUID() + ".jpg";
  let staged = "", canDelete = false;
  const run = (op: string, body?: BodyInit, admin = false) =>
    members(
      new Request(base + "?op=" + op, {
        method: "POST",
        body,
        headers: admin ? { authorization: "Bearer test" } : {},
      }),
    );
  try {
    for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
    globalThis.fetch = async (input, init) => {
      const r = new Request(input, init);
      const u = new URL(r.url);
      if (u.pathname === "/auth/v1/user") return Response.json({ id: "admin" });
      if (u.origin !== base) {
        calls.push(r.method);
        assert.equal(
          u.pathname,
          "/test-members/" + (r.method === "PUT" ? staged : old),
        );
        return new Response(null, {
          status: r.method === "DELETE" && !canDelete ? 403 : 200,
        });
      }
      switch (u.pathname) {
        case "/rest/v1/club_members": {
          assert.equal(u.searchParams.get("status"), "eq.PUBLISHED");
          assert(!u.searchParams.get("select")!.includes("birth_date"));
          return Response.json([{
            serial_number: "00001",
            name: "one",
            image_key: old,
          }]);
        }
        case "/rest/v1/member_image_cleanup": {
          if (r.method === "DELETE") {
            assert.equal(u.searchParams.get("object_key"), "in.(" + old + ")");
            calls.push("ack");
          } else {
            const data = await r.json();
            assert(Date.parse(data.retry_after) > Date.now());
            staged = data.object_key;
            calls.push("stage");
          }
          return new Response(null);
        }
        case "/rest/v1/rpc/ed_member_edit": {
          const { data } = await r.json();
          assert.equal(data.image_key, staged);
          assert.equal(data.staged, true);
          calls.push("edit");
          return Response.json({ saved: { name: "two" }, remove: old });
        }
        case "/rest/v1/rpc/ed_member_cleanup":
          return Response.json([old]);
        default:
          throw Error("unexpected DB call");
      }
    };
    for (
      const op of [
        "retry",
        "adminList",
        "adminImages",
        "delete",
        "save",
        "order",
      ]
    ) assert.equal((await run(op)).status, 401);
    assert.equal((await run("images", "[1]")).status, 400);
    assert.equal((await run("list&offset=0&search=abc")).status, 400);
    const page = await (await run("list&offset=0")).json();
    assert.equal(page.more, false);
    assert(!("image_key" in page.rows[0]));
    assert.equal(
      new URL(page.rows[0].image).searchParams.get("X-Amz-Expires"),
      "3600",
    );
    assert(Array.isArray(await (await run("list")).json()));
    const links = await (await run("images", '["00001"]')).json();
    assert(links[0].image.includes(old));
    const file =
      jpeg.encode({ data: new Uint8Array(256), width: 8, height: 8 }, 90).data;
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(file)]), "member.jpg");
    form.set("data", JSON.stringify({ image_key: old }));
    const result = await (await run("save", form, true)).json();
    assert.equal(result.cleanup, true);
    assert(result.saved.image.includes(staged));
    assert.deepEqual(calls, ["stage", "PUT", "edit", "DELETE"]);
    canDelete = true;
    assert.deepEqual(await (await run("retry", undefined, true)).json(), {
      cleanup: false,
      count: 1,
    });
    assert.deepEqual(calls.slice(4), ["DELETE", "ack"]);
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of saved) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});
