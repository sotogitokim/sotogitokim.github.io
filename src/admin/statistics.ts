import { request, money, kst } from "./calendar-api";
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const from = input("from"),
  to = input("to"),
  bounds = input("bounds");
const summary = document.getElementById("summary")!,
  stats = document.getElementById("stats")!;
type Work = {
  size_cm: number | null;
  price: number | null;
  style: string | null;
  body_part: string | null;
};
type Stats = {
  count: number;
  total: number | null;
  priced: number;
  average: number | null;
  minutes: number | null;
  works: Work[];
  ages: Record<string, number>;
};
let current: Stats | undefined,
  seq = 0;
function table(title: string, headers: string[], rows: string[][]) {
  const h = document.createElement("h2");
  h.textContent = title;
  const t = document.createElement("table");
  const header = t.createTHead().insertRow();
  for (const text of headers) {
    const th = document.createElement("th");
    th.textContent = text;
    header.append(th);
  }
  const body = t.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const text of row) tr.insertCell().textContent = text;
  }
  stats.append(h, t);
}
function render() {
  if (!current) return;
  stats.replaceChildren();
  const { count, total, priced, average, minutes, works, ages } = current;
  summary.textContent =
    "완료 예약 " +
    count +
    "건 · 타투 " +
    works.length +
    "개 · 총액 " +
    money(total) +
    " (금액 입력 " +
    priced +
    "건)";
  if (!count) return;
  const info = document.createElement("p");
  info.textContent =
    "예약당 평균 " +
    money(average) +
    " · 평균 작업 시간 " +
    (minutes == null ? "—" : minutes + "분");
  const note = document.createElement("small");
  note.textContent =
    "평균은 입력된 값만 계산합니다. 타투가 한 개면 개별 금액이 비어 있을 때 예약 총액을 사용합니다.";
  stats.append(info, note);
  table(
    "연령대",
    ["구간", "예약 수"],
    Object.entries(ages)
      .sort()
      .map(([a, n]) => [a, String(n)]),
  );
  function group(
    title: string,
    category: (w: Work) => string,
    labels?: string[],
  ) {
    const groups = new Map<string, Work[]>((labels || []).map((l) => [l, []]));
    for (const w of works) {
      const key = category(w);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(w);
    }
    const rows = Array.from(groups);
    if (!labels) rows.sort((a, b) => b[1].length - a[1].length);
    table(
      title,
      [title, "작업 수", "금액 입력", "평균 금액"],
      rows.map(([label, items]) => {
        const prices = items.flatMap((w) => (w.price == null ? [] : [w.price]));
        return [
          label,
          String(items.length),
          String(prices.length),
          money(
            prices.length
              ? Math.round(
                  prices.reduce((sum, n) => sum + n, 0) / prices.length,
                )
              : null,
          ),
        ];
      }),
    );
  }
  const cuts = bounds.value.split(",").map(Number);
  if (
    cuts.length > 30 ||
    cuts.some((n, i) => !Number.isFinite(n) || n <= (cuts[i - 1] ?? 0))
  ) {
    bounds.setCustomValidity("양수를 작은 순서대로 최대 30개 입력해 주세요.");
    bounds.reportValidity();
  } else {
    bounds.setCustomValidity("");
    try {
      localStorage.setItem("ed-size-bounds", bounds.value);
    } catch {}
    const labels = cuts.map((n, i) =>
      i ? cuts[i - 1] + " ~ " + n + " cm" : n + " cm 미만",
    );
    labels.push(cuts.at(-1) + " cm 이상");
    group(
      "크기",
      (w) =>
        w.size_cm == null
          ? "미입력"
          : labels[cuts.filter((c) => w.size_cm! >= c).length],
      labels,
    );
  }
  group("작업 부위", (w) => w.body_part || "미입력");
  group("스타일", (w) => w.style || "미입력");
}
async function load() {
  const id = ++seq;
  current = undefined;
  stats.replaceChildren();
  if (from.value && to.value && from.value > to.value) {
    summary.textContent = "시작 월이 끝 월보다 늦습니다.";
    return;
  }
  summary.textContent = "집계 중…";
  try {
    const result = await request("stats", {
      from: from.value || null,
      to: to.value || null,
    });
    if (id === seq) {
      current = result;
      render();
    }
  } catch (e) {
    if (id === seq) summary.textContent = String(e);
  }
}
try {
  bounds.value = localStorage.getItem("ed-size-bounds") || bounds.value;
} catch {}
bounds.oninput = () => bounds.setCustomValidity("");
bounds.onchange = render;
document.getElementById("period")!.onsubmit = (e) => {
  e.preventDefault();
  void load();
};
input("all").onclick = () => {
  from.value = to.value = "";
  void load();
};
input("this-month").onclick = () => {
  from.value = to.value = kst().slice(0, 7);
  void load();
};
void load();
