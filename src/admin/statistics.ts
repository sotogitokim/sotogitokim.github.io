import { request, money, kst, type Currency } from "./calendar-api";
import { countryName, type Locations } from "./work-location";
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const from = input("from"),
  to = input("to"),
  bounds = input("bounds");
const country = document.querySelector<HTMLSelectElement>("#country")!;
const city = document.querySelector<HTMLSelectElement>("#city")!;
const summary = document.getElementById("summary")!,
  stats = document.getElementById("stats")!;
type Group = {
  currency: Currency;
  k: string;
  label: string | null;
  n: number;
  average: number | null;
  minutes: number | null;
  priced: number;
  total?: number | null;
  hourly?: number | null;
};
type Report = {
  count: number;
  tattoos: number;
  bookings: Group[];
  groups: Group[];
  locations: Locations;
};
let locations: Locations = [],
  seq = 0;
function cities() {
  const selected = city.value;
  city.replaceChildren(new Option("전체 도시", ""));
  for (const [code, name] of locations)
    if (code === country.value && name) city.add(new Option(name, name));
  city.value = selected;
  if (city.selectedIndex < 0) city.selectedIndex = 0;
  city.disabled = city.length === 1;
}
function updateLocations(list: Locations) {
  locations = list;
  const selected = country.value;
  country.replaceChildren(new Option("전체 국가", ""));
  for (const code of new Set(list.map(([code]) => code)))
    country.add(new Option(countryName(code), code));
  country.value = selected;
  cities();
}
country.onchange = () => {
  city.value = "";
  cities();
};
function table(title: string, headers: string[], rows: string[][]) {
  if (!rows.length) return;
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
const duration = (n: number | null) => (n == null ? "—" : Math.round(n) + "분");
function render(report: Report, cuts: number[]) {
  updateLocations(report.locations);
  summary.textContent =
    "완료 예약 " + report.count + "건 · 타투 " + report.tattoos + "개";
  if (!report.count) return;
  const sizeLabels = cuts.map((n, i) =>
    i ? cuts[i - 1] + " ~ " + n + " cm" : n + " cm 미만",
  );
  sizeLabels.push(cuts.at(-1) + " cm 이상");
  function label({ label, k }: Group) {
    if (label == null) return "미입력";
    if (k === "size") return sizeLabels[Number(label)];
    if (k === "country") return countryName(label);
    if (k === "city") return countryName(label.slice(0, 2)) + label.slice(2);
    return label;
  }
  const summaries = report.bookings
    .filter((g) => g.k === "summary")
    .sort((a, b) => a.currency.localeCompare(b.currency));
  table(
    "통화별 매출",
    ["통화", "예약", "총액", "평균", "시간당"],
    summaries.map((g) => [
      g.currency,
      String(g.n),
      money(g.total ?? null, g.currency),
      money(g.average, g.currency),
      money(g.hourly ?? null, g.currency),
    ]),
  );
  const note = document.createElement("small");
  note.textContent =
    "금액·시간은 입력한 값만 계산해요. 시간당 매출은 총액과 작업 시간이 모두 있는 예약 기준이에요. 타투 한 개의 개별 값이 비어 있으면 예약 총액과 시간을 사용해요.";
  stats.append(note);
  const bookings = {
    month: "완료 월",
    country: "국가",
    city: "도시",
    age: "연령대",
    experience: "타투 경험",
  };
  const works = { size: "크기", part: "작업 부위", style: "스타일" };
  for (const { currency, minutes, priced } of summaries) {
    const info = document.createElement("h2");
    info.textContent =
      currency + " · 금액 입력 " + priced + "건 · 평균 " + duration(minutes);
    stats.append(info);
    for (const [k, title] of Object.entries({ ...bookings, ...works })) {
      const b = k in bookings;
      const groups = (b ? report.bookings : report.groups).filter(
        (g) => g.currency === currency && g.k === k,
      );
      groups.sort((a, b) =>
        k === "size"
          ? Number(a.label ?? Infinity) - Number(b.label ?? Infinity)
          : label(a).localeCompare(label(b), "ko", { numeric: true }),
      );
      table(
        title + " · " + currency,
        [
          title,
          b ? "예약" : "작업",
          b ? "총액" : "금액 입력",
          "평균 금액",
          "평균 시간",
        ],
        groups.map((g) => [
          label(g),
          String(g.n),
          b ? money(g.total ?? null, currency) : String(g.priced),
          money(g.average, currency),
          duration(g.minutes),
        ]),
      );
    }
  }
}
async function load() {
  const id = ++seq;
  const cuts = bounds.value.split(",").map(Number);
  if (
    cuts.length > 30 ||
    cuts.some((v, i) => !Number.isFinite(v) || v <= (cuts[i - 1] ?? 0))
  ) {
    bounds.setCustomValidity("양수를 작은 순서대로 최대 30개 입력해 주세요.");
    bounds.reportValidity();
    return;
  }
  bounds.setCustomValidity("");
  try {
    localStorage.setItem("ed-size-bounds", bounds.value);
  } catch {}
  stats.replaceChildren();
  if (from.value && to.value && from.value > to.value) {
    summary.textContent = "시작 월이 끝 월보다 늦습니다.";
    return;
  }
  summary.textContent = "집계 중…";
  try {
    const result = await request("stats", {
      report: 2,
      from: from.value || null,
      to: to.value || null,
      country: country.value || null,
      city: city.value || null,
      currency: input("currency").value || null,
      cuts,
    });
    if (id === seq) render(result, cuts);
  } catch (e) {
    if (id === seq) summary.textContent = String(e);
  }
}
try {
  bounds.value = localStorage.getItem("ed-size-bounds") || bounds.value;
} catch {}
bounds.oninput = () => bounds.setCustomValidity("");
bounds.onchange = () => void load();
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
