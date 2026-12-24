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
