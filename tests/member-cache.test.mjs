import assert from "node:assert/strict";
import test from "node:test";
import { createCache, imageBatch } from "../src/members/cache.ts";

test("member reads share in-flight work, expire from first load and retry errors", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const cache = createCache(2, 600_000);
  let calls = 0;
  const load = async () => ++calls;
  const first = cache.get("00001:en", load);
  assert.equal(cache.get("00001:en", load), first);
  assert.equal(await first, 1);
  assert.equal(await cache.get("00001:ko", load), 2);
  t.mock.timers.tick(599_999);
  assert.equal(await cache.get("00001:en", load), 1);
  t.mock.timers.tick(1);
  assert.equal(await cache.get("00001:en", load), 3);
  await assert.rejects(
    cache.get("00002:ko", async () => {
      throw Error("offline");
    }),
  );
  assert.equal(await cache.get("00002:ko", load), 4);
});

test("least recently read profile is evicted and clearing drops every entry", async () => {
  const cache = createCache(2, 60000);
  let calls = 0;
  const load = async () => ++calls;
  await cache.get("A", load);
  await cache.get("B", load);
  await cache.get("A", load);
  await cache.get("C", load);
  assert.equal(await cache.get("A", load), 1);
  assert.equal(await cache.get("B", load), 4);
  cache.clear();
  assert.equal(await cache.get("B", load), 5);
});

test("image renewals share one request per 100 serials and tolerate missing files", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const renew = imageBatch(async (ids) => {
    calls.push(ids.length);
    return ids
      .filter((id) => id !== "00000")
      .map((serial_number) => ({
        serial_number,
        image: "image" + serial_number,
      }));
  });
  const urls = Array.from({ length: 101 }, (_, i) =>
    renew(String(i).padStart(5, "0")),
  );
  assert.equal(renew("00001"), urls[1]);
  t.mock.timers.tick(60);
  assert.equal(renew("00001"), urls[1]);
  t.mock.timers.tick(60);
  const result = await Promise.all(urls);
  assert.deepEqual(calls, [100, 1]);
  assert.equal(result[0], undefined);
  assert.equal(result[100], "image00100");
});

test("failed image renewals finish without a retry loop", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const renew = imageBatch(async (ids) => {
    if (++calls === 1) throw Error("offline");
    return [{ serial_number: ids[0], image: "ok" }];
  });
  const pending = renew("00001");
  t.mock.timers.tick(60);
  assert.equal(await pending, undefined);
  t.mock.timers.tick(1000);
  assert.equal(calls, 1);
  const retry = renew("00001");
  t.mock.timers.tick(60);
  assert.equal(await retry, "ok");
});
