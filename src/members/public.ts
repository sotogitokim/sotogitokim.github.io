import { api } from "./api";
import { setImage, type Member, type Detail } from "./shared";
import { catalog } from "./catalog";
import { createCache } from "./cache";
let ko = document.documentElement.lang === "ko";
const $ = (id: string) => document.getElementById(id)!;
const list = catalog();
const message = $("member-message");
const cache = createCache<{
  member: Member;
  html: string;
  minimum_length: number;
}>(30, 10 * 60_000);
let visible: Member | undefined;
async function getProfile(serial: string) {
  const member =
    list.find(serial) ??
    (visible?.serial_number === serial ? visible : undefined);
  const [data, { renderDescription }] = await Promise.all([
    api(
      "detail&serial=" +
        serial +
        "&lang=" +
        (ko ? "ko" : "en") +
        (member ? "" : "&full=1"),
    ) as Promise<Detail & Member>,
    import("./markdown"),
  ]);
  return {
    member: member ?? {
      serial_number: serial,
      name: data.name,
      image: data.image,
    },
    html: renderDescription(data.description, "center"),
    minimum_length: data.minimum_length,
  };
}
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
  if (!serial) $("catalog").hidden = false;
  $("catalog").inert = !!serial;
  document.querySelector<HTMLElement>(".navigation > button")!.inert = !!serial;
  if (!serial) {
    visible = undefined;
    sheet.close();
    await list.show();
    return;
  }
  if (!translating) {
    $("profile").hidden = true;
    if (!sheet.open) sheet.show();
    $("sheet-scroll").scrollTop = 0;
  }
  const key = serial + ":" + document.documentElement.lang;
  try {
    if (!/^\d{5}$/.test(serial)) throw Error();
    if (!translating) status.textContent = ko ? "불러오는 중…" : "Loading…";
    const detail = await cache.get(key, () => getProfile(serial));
    if (seq !== revision) return;
    const member = list.find(serial) ?? detail.member;
    visible = member;
    const portrait = $("portrait") as HTMLImageElement;
    setImage(portrait, member);

    $("organism").textContent = member.name;
    $("serial").textContent = "(" + serial + ")";
    $("length").textContent = detail.minimum_length + " cm";
    $("description").innerHTML = detail.html;
    status.textContent = "";
    $("profile").hidden = false;
  } catch {
    if (seq !== revision) return;
    $("profile").hidden = true;
    status.textContent = ko
      ? "멤버를 불러올 수 없습니다. "
      : "Member unavailable. ";
  }
}
window.addEventListener("hashchange", () => void route());
document
  .querySelector("[data-language-switch]")
  ?.addEventListener("language-request", (event) => event.preventDefault());
document.addEventListener("language-changed", () => {
  ko = document.documentElement.lang === "ko";
  $("zoom").setAttribute("aria-label", ko ? "이미지 확대" : "Enlarge image");
  $("close-viewer").setAttribute("aria-label", ko ? "닫기" : "Close");
  $("lookup-label").textContent = ko
    ? "시리얼 넘버 검색"
    : "Search by serial number";
  const book = document.querySelector<HTMLAnchorElement>(".book")!;
  book.href = (ko ? "/ko" : "") + "/everything-donut/booking/";
  list.labels();
  if (location.hash) void route(true);
});
void route();
