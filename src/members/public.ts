import { api, card, type Member, type Detail } from "./shared";
let ko = document.documentElement.lang === "ko";
const $ = (id: string) => document.getElementById(id)!;
const search = $("lookup") as HTMLInputElement,
  grid = $("collection"),
  message = $("member-message");
let members: Member[] = [];
const cache = new Map<string, Promise<Detail>>();
function filter() {
  const value = search.value.trim();
  let count = 0;
  for (const child of Array.from(grid.children) as HTMLElement[]) {
    child.hidden = !child.dataset.serial?.includes(value);
    if (!child.hidden) count++;
  }
  $("result-count").textContent = count
    ? ""
    : ko
      ? "해당하는 멤버가 없습니다."
      : "No members found.";
}
search.oninput = filter;
const sheet = $("sheet") as HTMLDialogElement;
const viewer = $("viewer") as HTMLDialogElement;
$("zoom").onclick = () => {
  const portrait = $("portrait") as HTMLImageElement;
  const full = $("full-image") as HTMLImageElement;
  full.src = portrait.src;
  full.alt = portrait.alt;
  viewer.showModal();
};
viewer.onclick = () => viewer.close();
const status = $("sheet-status");
let revision = 0;
function closeSheet() {
  history.replaceState(history.state, "", location.pathname + location.search);
  void route();
}
$("close-sheet").onclick = closeSheet;
document.addEventListener("keydown", (event) => {
  if (sheet.open && !viewer.open && event.key === "Escape") {
    event.preventDefault();
    closeSheet();
  }
});
async function route(translating = false) {
  if (viewer.open) viewer.close();
  const serial = location.hash.slice(1),
    seq = ++revision;
  message.textContent = "";
  $("catalog").hidden = false;
  $("catalog").inert = !!serial;
  document.querySelector<HTMLElement>(".navigation > button")!.inert = !!serial;
  if (!serial) {
    sheet.close();
    return;
  }
  if (!translating) {
    $("profile").hidden = true;
    if (!sheet.open) sheet.show();
    $("sheet-scroll").scrollTop = 0;
  }
  const key = serial + ":" + document.documentElement.lang;
  const member = members.find((m) => m.serial_number === serial);
  try {
    if (!member) throw Error();
    if (!translating) status.textContent = ko ? "불러오는 중…" : "Loading…";
    if (!cache.has(key))
      cache.set(
        key,
        api("detail&serial=" + serial + "&lang=" + (ko ? "ko" : "en")),
      );
    const [detail, { renderDescription }] = await Promise.all([
      cache.get(key)!,
      import("./markdown"),
    ]);
    if (seq !== revision) return;
    const portrait = $("portrait") as HTMLImageElement;
    portrait.src = member.image;
    portrait.alt = member.name;

    $("organism").textContent = member.name;
    $("serial").textContent = "(" + serial + ")";
    $("length").textContent = detail.minimum_length + " cm";
    $("description").innerHTML = renderDescription(
      detail.description,
      "center",
    );
    status.textContent = "";
    $("profile").hidden = false;
  } catch {
    cache.delete(key);
    if (seq !== revision) return;
    $("profile").hidden = true;
    status.textContent = ko
      ? "멤버를 불러올 수 없습니다. "
      : "Member unavailable. ";
  }
}
async function start() {
  try {
    members = await api("list");
    grid.replaceChildren(...members.map((m) => card(m)));
    filter();
    window.addEventListener("hashchange", () => void route());
    document
      .querySelector("[data-language-switch]")
      ?.addEventListener("language-request", (event) => event.preventDefault());
    document.addEventListener("language-changed", () => {
      ko = document.documentElement.lang === "ko";
      $("zoom").setAttribute(
        "aria-label",
        ko ? "이미지 확대" : "Enlarge image",
      );
      $("close-viewer").setAttribute("aria-label", ko ? "닫기" : "Close");
      $("lookup-label").textContent = ko
        ? "시리얼 넘버 검색"
        : "Search by serial number";
      const book = document.querySelector<HTMLAnchorElement>(".book")!;
      book.href = (ko ? "/ko" : "") + "/everything-donut/booking/";
      filter();
      if (location.hash) void route(true);
    });
    await route();
  } catch {
    message.textContent = ko
      ? "목록을 불러오지 못했습니다."
      : "Unable to load members.";
  }
}
void start();
