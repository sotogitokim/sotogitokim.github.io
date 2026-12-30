import { adminToken, finishQuery } from "../admin/auth";
import { api, card, type Member, type Detail } from "./shared";
import { renderDescription } from "./markdown";
type Row = Member & { id: string; status: string; updated_at: string };
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const grid = $("grid"),
  notice = $("notice"),
  editor = $<HTMLFormElement>("editor"),
  dialog = editor.closest("dialog")!,
  order = $<HTMLButtonElement>("order"),
  preview = $<HTMLImageElement>("preview");
const field = (key: string) =>
  editor.elements.namedItem(key) as HTMLInputElement;
const file = field("image");
let rows: Row[] = [],
  current: Row | undefined,
  sorting = false,
  objectUrl = "",
  loading = false;
async function manage(op: string, data?: object, image?: Blob) {
  const token = await adminToken();
  if (!token) throw Error("로그인이 필요합니다.");
  const body = new FormData();
  if (data) body.set("data", JSON.stringify(data));
  if (image) body.set("file", image, "member.jpg");
  return api(op, token, data ? body : null);
}
function render() {
  grid.replaceChildren(
    ...rows.map((row) => {
      const el = card(row, true);
      el.classList.toggle("draft", row.status === "DRAFT");
      el.dataset.id = row.id;
      el.onclick = () => {
        if (!sorting && !loading) void edit(row);
      };
      return el;
    }),
  );
  notice.textContent = rows.length ? "" : "첫 멤버를 추가해 주세요.";
  order.disabled = rows.length < 2;
}
async function load() {
  loading = true;
  try {
    rows = await manage("adminList");
    finishQuery(true);
    render();
  } catch (e) {
    notice.textContent = String(e);
    order.disabled = true;
  } finally {
    loading = false;
    finishQuery();
  }
}
function mode(enabled: boolean) {
  sorting = enabled;
  grid.classList.toggle("sorting", enabled);
  $("new").hidden = enabled;
  $("cancel").hidden = !enabled;
  order.textContent = enabled ? "순서 저장" : "순서 변경";
  notice.textContent = enabled
    ? "카드를 드래그하거나 방향키로 이동한 뒤 순서를 저장하세요."
    : "";
}
$("cancel").onclick = () => {
  mode(false);
  render();
};
order.onclick = async () => {
  if (!sorting) return mode(true);
  const before = rows.map((r) => r.id),
    ids = Array.from(grid.children, (c) => (c as HTMLElement).dataset.id);
  if (ids.every((id, i) => id === before[i])) return mode(false);
  $("members").inert = true;
  try {
    await manage("order", { ids, before });
    mode(false);
    await load();
  } catch (e) {
    notice.textContent = String(e);
  } finally {
    $("members").inert = false;
  }
};
let drag: HTMLElement | undefined;
function move(el: HTMLElement, target: Element) {
  if (el === target) return;
  if (el.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)
    target.after(el);
  else target.before(el);
}
grid.onpointerdown = (e) => {
  if (!sorting || !e.isPrimary) return;
  drag = (e.target as Element).closest<HTMLElement>(".specimen") ?? undefined;
  if (!drag) return;
  grid.setPointerCapture(e.pointerId);
  drag.classList.add("dragging");
};
grid.onpointermove = (e) => {
  if (!drag || !grid.hasPointerCapture(e.pointerId)) return;
  const target = document
    .elementFromPoint(e.clientX, e.clientY)
    ?.closest(".specimen");
  if (target) move(drag, target);
  if (e.clientY < 64 || e.clientY > innerHeight - 64)
    window.scrollBy(0, e.clientY < 64 ? -18 : 18);
};
grid.onlostpointercapture = () => {
  drag?.classList.remove("dragging");
  drag = undefined;
};
grid.onkeydown = (e) => {
  if (!sorting || !e.key.startsWith("Arrow")) return;
  e.preventDefault();
  const el = e.target as HTMLElement;
  const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const delta = (
    { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols } as Record<
      string,
      number
    >
  )[e.key];
  const target = grid.children[Array.from(grid.children).indexOf(el) + delta];
  if (target) {
    move(el, target);
    el.focus();
  }
};
function showImage() {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  const next = file.files?.[0];
  objectUrl = next ? URL.createObjectURL(next) : "";
  const src = objectUrl || current?.image;
  preview.hidden = !src;
  if (src) preview.src = src;
  else preview.removeAttribute("src");
}
file.onchange = showImage;
dialog.onclose = () => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
};
$("close").onclick = () => dialog.close();
$("new").onclick = () => void edit();
const previews = Array.from(
  editor.querySelectorAll<HTMLElement>("[data-language]"),
  (section) => {
    const description = section.querySelector("textarea")!,
      details = section.querySelector("details")!;
    function updateBody() {
      if (details.open)
        section.querySelector(".prose")!.innerHTML = renderDescription(
          description.value,
          "center",
        );
    }
    details.ontoggle = description.oninput = updateBody;
    for (const control of section.querySelectorAll<HTMLButtonElement>(
      "[data-align]",
    )) {
      control.onclick = () => {
        const a = description.selectionStart,
          b = description.selectionEnd;
        const prefix = "\n:::" + control.dataset.align + "\n";
        let start = a,
          end = b;
        const marker = description.value
          .slice(0, a)
          .match(/\n:::(left|center|right)\n$/);
        if (marker && description.value.slice(b).startsWith("\n:::\n")) {
          start -= marker[0].length;
          end += 5;
        }
        description.setRangeText(
          prefix + description.value.slice(a, b) + "\n:::\n",
          start,
          end,
        );
        description.focus();
        description.setSelectionRange(
          start + prefix.length,
          start + prefix.length + b - a,
        );
        updateBody();
      };
    }
    return updateBody;
  },
);
async function edit(row?: Row) {
  if (loading) return;
  loading = true;
  try {
    const data:
      (Detail & { birth_date: string; updated_at: string }) | undefined = row
      ? await manage("adminDetail&serial=" + row.serial_number)
      : undefined;
    if (data && row?.updated_at !== data.updated_at)
      throw Error("변경된 멤버입니다. 새로고침해 주세요.");
    current = row;
    editor.reset();
    field("serial_number").required = !!row;
    $("title").textContent = row ? "멤버 수정" : "멤버 추가";
    $("delete").hidden = !row;
    file.required = !row;
    for (const [key, value] of Object.entries({ ...row, ...data })) {
      if (
        [
          "serial_number",
          "name",
          "status",
          "minimum_length",
          "birth_date",
          "description",
          "description_en",
        ].includes(key)
      )
        field(key).value = String(value ?? "");
    }
    showImage();
    previews.forEach((update) => update());
    $("feedback").textContent = "";
    dialog.showModal();
    dialog.scrollTop = 0;
  } catch (e) {
    notice.textContent = String(e);
  } finally {
    loading = false;
  }
}
async function jpeg(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("이미지 변환 실패"))),
      "image/jpeg",
      0.9,
    ),
  );
}
async function submit(remove: boolean) {
  if (editor.inert) return;
  if (remove && !confirm("멤버와 이미지를 삭제할까요?")) return;
  editor.inert = true;
  try {
    const form = new FormData(editor);
    form.delete("image");
    const data = {
      ...Object.fromEntries(form),
      id: current?.id,
      updated_at: current?.updated_at,
    };
    if (!remove && Number(form.get("minimum_length")) <= 0)
      throw Error("최소 길이는 0보다 커야 합니다.");
    if (
      !remove &&
      rows.some(
        (r) =>
          r.id !== current?.id && r.serial_number === form.get("serial_number"),
      )
    )
      throw Error("이미 등록된 번호입니다.");
    $("feedback").textContent = "처리 중…";
    const image = file.files?.[0];
    const result = await manage(
      remove ? "delete" : "save",
      data,
      !remove && image ? await jpeg(image) : undefined,
    );
    dialog.close();
    await load();
    if (result.cleanup)
      notice.textContent = "변경은 저장됐지만 이전 이미지 정리가 필요합니다.";
  } catch (e) {
    $("feedback").textContent = String(e);
  } finally {
    editor.inert = false;
  }
}
dialog.oncancel = (e) => {
  if (editor.inert) e.preventDefault();
};
editor.onsubmit = (e) => {
  e.preventDefault();
  void submit(false);
};
$("delete").onclick = () => void submit(true);
void load();
