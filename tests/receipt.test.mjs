import assert from "node:assert/strict";
import test from "node:test";
import { decodeReceipt, encodeReceipt } from "../src/shared/receipt.ts";

const hash = (version, values) =>
  "#" +
  version +
  "." +
  Buffer.from(JSON.stringify(values)).toString("base64url");

test("multi-tattoo receipts preserve expressions, durations and Markdown", () => {
  const receipt = {
    date: "12월 24일 14:00",
    tattoos: [
      {
        formula: "8cm * 3만원",
        extras: [
          { operator: "+", formula: "8 (부위)" },
          { operator: "-", formula: "5천원" },
        ],
        duration: "2시간",
      },
      { formula: "두 번째", extras: [], duration: "1시간" },
    ],
    price: "직접 입력",
    notice: "**안내**\n- 🍩",
  };
  assert.deepEqual(decodeReceipt("#" + encodeReceipt(receipt)), {
    ...receipt,
    markdown: true,
  });
});

test("old receipts keep literal instructions", () => {
  const fields = ["date", "formula", "price", "duration", "notice"];
  const values = ["오늘", "2 * 3", "6", "1h", "**안내**"];
  const params = new URLSearchParams(fields.map((key, i) => [key, values[i]]));
  for (const link of ["#" + params, hash("v1", values)]) {
    assert.deepEqual(decodeReceipt(link), {
      date: "오늘",
      tattoos: [{ formula: "2 * 3", extras: [], duration: "1h" }],
      price: "6",
      notice: "**안내**",
      markdown: false,
    });
  }
});

test("empty page and malformed links are distinct", () => {
  assert.equal(decodeReceipt("").date, "");
  for (const link of [
    "#broken",
    "#v2.!",
    hash("v1", []),
    hash("v2", ["", [["", [["+", 1]], ""]], "", ""]),
  ]) {
    assert.equal(decodeReceipt(link), null);
  }
});

test("compact links preserve special characters, blank fields and legacy v2 data", () => {
  for (const notice of [
    "",
    "a ~!x#+%&?=:/ 🍩\n**test**",
    "안녕하세요. ".repeat(20),
  ]) {
    const date = "2027/01/05 12:30";
    const formula = "10 cm * 2";
    const receipt = {
      date,
      price: "",
      notice,
      tattoos: [
        { formula, duration: "", extras: [{ operator: "+", formula: "5" }] },
      ],
    };
    const old = hash("v2", [date, [[formula, [["+", "5"]], ""]], "", notice]);
    const url = new URL(
      "https://www.sotogito.com/everything-donut/booking-confirmation/",
    );
    const copied = "#" + encodeReceipt(receipt);
    url.hash = copied;
    if (notice.includes("안녕하세요")) assert.ok(copied.includes("안녕하세요"));
    assert.ok(copied.startsWith("#v7."));
    for (const fragment of [old, copied, url.hash]) {
      assert.deepEqual(decodeReceipt(fragment), { ...receipt, markdown: true });
    }
    assert.equal(decodeReceipt(url.hash.slice(0, -1)), null);
  }
});

test("v3 Base64 fields remain readable, v4 leading colons stay literal", () => {
  assert.equal(
    decodeReceipt("#v3.~~!:7JW9IDUw66eM7JuQ~!x").tattoos[0].formula,
    "약 50만원",
  );
  assert.equal(decodeReceipt("#v4.~~!:hello~!x").tattoos[0].formula, ":hello");
});

test("operators remain readable without confusing plus signs and spaces", () => {
  const extras = [
    { operator: "+", formula: "8만원" },
    { operator: "-", formula: "5천원" },
  ];
  const receipt = {
    date: "",
    price: "",
    notice: "a_b + c",
    tattoos: [{ formula: "1 + 2", duration: "", extras }],
  };
  const hash = encodeReceipt(receipt);
  assert.ok(hash.includes("~+~8만원~-~5천원"));
  assert.deepEqual(decodeReceipt("#" + hash), { ...receipt, markdown: true });
  assert.deepEqual(
    decodeReceipt("#v4.~~a_b+%2B+c!1+%2B+2~~%2B~8만원~-~5천원!x"),
    { ...receipt, markdown: true },
  );
});

test("line breaks stay in one URL without confusing literal semicolons or older links", () => {
  const text = "첫 줄\n\n둘째 줄; + _ %0A\n";
  const receipt = {
    date: text,
    price: text,
    notice: text,
    tattoos: [
      {
        formula: text,
        duration: text,
        extras: [{ operator: "+", formula: text }],
      },
    ],
  };
  const fragment = encodeReceipt(receipt);
  assert.ok(fragment.includes("첫_줄;;둘째_줄=3B"));
  assert.doesNotMatch(fragment, /%0A|%0D|[\r\n]/i);
  const url = new URL("https://example.org/#" + fragment);
  assert.deepEqual(decodeReceipt(url.hash), { ...receipt, markdown: true });
  assert.equal(decodeReceipt("#v5.~~a;b%0Ac!x").notice, "a;b\nc");
  assert.equal(
    decodeReceipt("#" + encodeReceipt({ ...receipt, notice: "a\r\nb" })).notice,
    "a\nb",
  );
});

test("v6 headings survive the reported messenger rewrite", () => {
  const direct =
    "#v6.2026,12,12,_10:29~55~intro;%23%23_3!8cm(기본)_*_30,000원~약_4시간~+~30,000원~-~10,000!x";
  const forwarded = encodeURI(direct);
  assert.ok(forwarded.includes("%2523%2523_3"));
  assert.deepEqual(decodeReceipt(forwarded), decodeReceipt(direct));
  assert.equal(decodeReceipt(forwarded).notice, "intro\n## 3");
});

test("v7 keeps user text separate from URL escaping across messenger hops", () => {
  const text =
    "## 3\n**강조**\n[지도](https://example.org/?a=1&b=%23)\n%23 literal\n=23 + _ ~ ; !x 🍩\u00a0";
  const receipt = {
    date: "약 4시간",
    price: "30,000원",
    notice: text,
    tattoos: [
      {
        formula: text,
        duration: "1h",
        extras: [{ operator: "+", formula: "1+2" }],
      },
    ],
  };
  const raw = "#" + encodeReceipt(receipt);
  assert.ok(!raw.includes("%"));
  for (const link of [
    raw,
    encodeURI(raw),
    encodeURI(encodeURI(raw)),
    "#" + encodeURIComponent(raw.slice(1)),
  ]) {
    assert.deepEqual(
      decodeReceipt(new URL("https://example.org/" + link).hash),
      { ...receipt, markdown: true },
    );
  }
  assert.equal(decodeReceipt("#v7.~~=2!x"), null);
});
