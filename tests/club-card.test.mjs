import assert from "node:assert/strict";
import test from "node:test";
import {
  afterLinkFromWelcome,
  cardLinks,
  photoBudget,
  readCard,
} from "../src/shared/club-card.ts";

const origin = "https://example.org";
const photo = "data:image/webp;base64,+/8=";

test("existing WebP and JPEG links retain their caption and image format", () => {
  assert.deepEqual(readCard("#club=w-_8=&text=2026.12.24%20%26%20Me"), {
    photo,
    caption: "2026.12.24 & Me",
  });
  assert.deepEqual(readCard("#club=j-_8=&text="), {
    photo: "data:image/jpeg;base64,+/8=",
    caption: "",
  });
});

test("the guest language does not change the English card or its data", () => {
  const caption = "한글 🍩 #1 + 2\n& <3";
  for (const lang of ["ko", "en"]) {
    const { guest, preview, after } = cardLinks(origin, lang, photo, caption);
    const prefix = lang === "ko" ? "/ko" : "";
    assert.equal(
      new URL(guest).pathname,
      prefix + "/everything-donut/welcome-to-everything-club/",
    );
    assert.equal(
      new URL(after).pathname,
      prefix + "/everything-donut/after-linkhub/",
    );
    assert.equal(new URL(preview).pathname, "/everything-donut/club-card/");
    for (const url of [new URL(guest), new URL(preview), new URL(after)]) {
      assert.equal(url.search, "");
      assert.deepEqual(readCard(url.hash), { photo, caption });
    }
  }
});

test("a full-length Korean caption fits with the largest image", () => {
  const caption = "가".repeat(240);
  const image = "data:image/webp;base64," + "A".repeat(95976);
  const { guest } = cardLinks(origin, "ko", image, caption);
  assert.deepEqual(readCard(new URL(guest).hash), { photo: image, caption });
});

test("missing fields, unknown formats and oversized inputs are ignored", () => {
  for (const hash of [
    "",
    "#club=w-_8=",
    "#club=x-_8=&text=",
    "#club=w*&text=",
    "#club=w-_8=&text=" + "x".repeat(241),
    "#club=w" + "A".repeat(96000) + "&text=",
  ]) {
    assert.equal(readCard(hash), undefined);
  }
});

test("a pasted Welcome link keeps each customer's language, photo and caption", () => {
  for (const lang of ["en", "ko"]) {
    const { guest, after, preview } = cardLinks(
      origin,
      lang,
      photo,
      "날짜 + #1 🍩",
    );
    assert.equal(afterLinkFromWelcome(guest, origin), after);
    for (const invalid of [
      preview,
      after,
      guest.split("#")[0] + "#club=broken",
      guest.replace(origin, "https://other.example"),
      "bad",
    ]) {
      assert.equal(afterLinkFromWelcome(invalid, origin), null);
    }
  }
});

test("photo-free links use the default Welcome and merge without a fragment", () => {
  for (const language of ["en", "ko"]) {
    const { guest, after, preview } = cardLinks(
      origin,
      language,
      "",
      "previous caption",
    );
    assert.equal(new URL(guest).hash, "");
    assert.equal(new URL(preview).hash, "");
    assert.equal(afterLinkFromWelcome(guest, origin), after);
    assert.equal(new URL(after).hash, "");
  }
});

test("the full URL budget covers both destinations and the card preview", () => {
  const caption = "평택 🍩 + #1";
  for (const lang of ["en", "ko"]) {
    const budget = photoBudget(origin, lang, caption, 1000);
    const image =
      "data:image/webp;base64," +
      btoa("a".repeat(Math.floor((budget * 3) / 4)));
    const urls = cardLinks(origin, lang, image, caption);
    const longest = Math.max(...Object.values(urls).map((url) => url.length));
    assert.ok(longest >= 999 && longest <= 1000);
    assert.equal(afterLinkFromWelcome(urls.guest, origin), urls.after);
  }
});

test("pixel thumbnails round-trip and invalid dimensions are rejected", async () => {
  const { packPixels, pixelWidths } =
    await import("../src/shared/club-pixels.ts");
  for (const width of pixelWidths) {
    const image = packPixels(
      new Uint8ClampedArray(width * width * 3).fill(255),
    );
    const { guest } = cardLinks(origin, "ko", image, "서울");
    assert.deepEqual(readCard(new URL(guest).hash), {
      photo: image,
      caption: "서울",
    });
  }
  assert.equal(readCard("#club=pAAAA.x"), undefined);
});

test("R2 references stay short and retain the same token across destinations", async () => {
  const { sharedLinks, welcomeToken } =
    await import("../src/shared/club-card.ts");
  const token = "abc.def." + "x".repeat(43);
  for (const lang of ["ko", "en"]) {
    const links = sharedLinks(origin, lang, token);
    assert.equal(afterLinkFromWelcome(links.guest, origin), links.after);
    for (const url of Object.values(links)) {
      assert.equal(welcomeToken(new URL(url).hash), token);
      assert.ok(url.length < 1000);
    }
  }
  assert.equal(welcomeToken("#club=rbad"), undefined);
  assert.throws(() => sharedLinks(origin, "ko", "x".repeat(1000)));
});
