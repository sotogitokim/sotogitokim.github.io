import assert from "node:assert/strict";
import test from "node:test";
import { renderDescription } from "../src/members/markdown.ts";

test("member markdown aligns selected paragraphs and escapes raw HTML", () => {
  const html = renderDescription(
    ":::center\n**Test**\n:::\nHello\n<script>bad()</script>",
  );
  assert.match(html, /text-align:center.*<strong>Test<\/strong>/s);
  assert.match(html, /text-align:left.*Hello/s);
  assert.ok(!html.includes("<script>"));
});
test("right alignment ends at the closing marker", () => {
  const html = renderDescription(":::right\nRight\n:::\nNext");
  assert.match(html, /text-align:right.*Right.*text-align:left.*Next/s);
});
