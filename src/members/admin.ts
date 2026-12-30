import { adminToken, finishQuery } from "../admin/auth";
import { api, type Page } from "./api";
import { card, updateCard, setImage, type Member, type Detail } from "./shared";
import { bindReorder } from "./reorder";
import { bindPreviews, jpeg } from "./editor";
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
const updatePreviews = bindPreviews(editor);
bindReorder(grid, () => sorting);
function memberCard(row: Row) {
  const el = card(row, true);
  el.classList.toggle("draft", row.status === "DRAFT");
  el.dataset.id = row.id;
  el.onclick = () => {
    if (!sorting && !loading) void edit(row);
  };
  return el;
}
function updateControls() {
  notice.textContent = rows.length ? "" : "첫 멤버를 추가해 주세요.";
  order.disabled = rows.length < 2;
}
async function load() {
  loading = true;
  const add = $<HTMLButtonElement>("new");
  add.disabled = true;
  order.disabled = true;
  try {
    // Reordering requires the complete list, including drafts.
    let page: Page<Row>;
    do {
      page = await manage("adminList&offset=" + rows.length);
      rows.push(...page.rows);
    } while (page.more);
    grid.replaceChildren(...rows.map(memberCard));
    updateControls();
    add.disabled = false;
    finishQuery(true);
  } catch (e) {
    notice.textContent = String(e);
  } finally {
    loading = false;
    finishQuery();
  }
}
type SavedRow = Omit<Row, "image"> & { image?: string };
function applyChange(saved?: SavedRow) {
  if (current) {
    const index = rows.indexOf(current);
    const element = grid.children[index] as HTMLElement;
    if (saved) {
      Object.assign(current, saved);
      updateCard(element, current);
      element.classList.toggle("draft", current.status === "DRAFT");
    } else {
      rows.splice(index, 1);
      element.remove();
    }
  } else if (saved?.image) {
    const added = { ...saved, image: saved.image };
    rows.unshift(added);
    grid.prepend(memberCard(added));
  }
  updateControls();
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
  const nodes = new Map(
    Array.from(grid.children, (el) => [(el as HTMLElement).dataset.id, el]),
  );
  grid.replaceChildren(...rows.map((row) => nodes.get(row.id)!));
};
order.onclick = async () => {
  if (loading) return;
  if (!sorting) return mode(true);
  const before = rows.map((r) => r.id),
    ids = Array.from(grid.children, (c) => (c as HTMLElement).dataset.id!);
  if (ids.every((id, i) => id === before[i])) return mode(false);
  $("members").inert = true;
  try {
    const { versions } = await manage("order", {
      ids,
      before,
      timestamps: rows.map((r) => r.updated_at),
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    rows = ids.map((id) => {
      const row = byId.get(id)!;
      if (versions[id]) row.updated_at = versions[id];
      return row;
    });
    mode(false);
  } catch (e) {
    notice.textContent = String(e);
  } finally {
    $("members").inert = false;
  }
};
function showImage() {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  const next = file.files?.[0];
  objectUrl = next ? URL.createObjectURL(next) : "";
  preview.onerror = null;
  preview.hidden = !objectUrl && !current;
  if (objectUrl) preview.src = objectUrl;
  else if (current) setImage(preview, current);
  else preview.removeAttribute("src");
}
file.onchange = showImage;
dialog.onclose = () => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
};
$("close").onclick = () => dialog.close();
$("new").onclick = () => void edit();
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
    updatePreviews();
    $("feedback").textContent = "";
    dialog.showModal();
    dialog.scrollTop = 0;
  } catch (e) {
    notice.textContent = String(e);
  } finally {
    loading = false;
  }
}
async function submit(remove: boolean) {
  if (editor.inert) return;
  if (remove && !confirm("멤버와 이미지를 삭제할까요?")) return;
  editor.inert = true;
  try {
    const form = new FormData(editor);
    form.delete("image");
    const data = {
      ...(!remove && Object.fromEntries(form)),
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
    if (!remove && (!result.saved || (!current && !result.saved.image))) {
      notice.textContent = "저장 결과를 확인하려면 새로고침해 주세요.";
      return;
    }
    applyChange(remove ? undefined : result.saved);
    if (result.cleanup)
      notice.textContent =
        "저장됐습니다. 목록 아래에서 이미지 정리를 다시 시도해 주세요.";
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
const retry = $<HTMLButtonElement>("retry-images");
retry.onclick = async () => {
  retry.disabled = true;
  const status = $("cleanup-status");
  try {
    const { cleanup, count } = await manage("retry");
    status.textContent = cleanup
      ? "일부 이미지 정리에 실패했습니다. 잠시 후 다시 시도해 주세요."
      : count === 10
        ? "10건을 정리했습니다. 남은 항목은 한 번 더 눌러 확인하세요."
        : count
          ? count + "건을 정리했습니다."
          : "지금 정리할 이미지가 없습니다.";
  } catch (e) {
    status.textContent = String(e);
  } finally {
    retry.disabled = false;
  }
};
void load();
