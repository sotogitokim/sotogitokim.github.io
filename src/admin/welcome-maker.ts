import { preparePhoto, presets } from "./club-photo";
import { uploadImage, deleteImage, imageError, type Share } from "./images";
import { afterPath, cardLinks, sharedLinks } from "../shared/club-card";

const file = document.querySelector<HTMLInputElement>("#file")!;
const caption = document.querySelector<HTMLTextAreaElement>("#caption")!;
const select = (id: string) =>
  document.querySelector<HTMLSelectElement>("#" + id)!;
const language = select("language"),
  destination = select("destination"),
  quality = select("quality"),
  color = select("color"),
  days = select("days");
const preview = document.querySelector<HTMLImageElement>("#preview")!;
const result = document.getElementById("result")!;
const link = document.querySelector<HTMLInputElement>("#link")!;
const status = document.querySelector<HTMLElement>('[role="status"]')!;
const upload = document.querySelector<HTMLButtonElement>("#upload")!;
const remove = document.querySelector<HTMLButtonElement>("#delete-photo")!;
const clear = document.querySelector<HTMLButtonElement>("#clear")!;
const anchor = (id: string) =>
  document.querySelector<HTMLAnchorElement>("#" + id)!;
const line = document.getElementById("line")!;
let prepared: Blob | undefined;
// Scope uploads to the currently selected file. Editing a draft does not
// revoke the original link or discard the ability to delete that photo.
type Uploaded = {
  share: Share;
  caption: string;
  revised: boolean;
  description: string;
};
const uploads = new Map<string, Uploaded>();
const variant = () => [quality.value, color.value, days.value].join("/");
const savedActions = document.getElementById("saved-actions")!;
function selected() {
  const item = uploads.get(variant());
  return item && item.share.expires > Date.now() / 1000 ? item : undefined;
}
function deletionTarget() {
  return selected() ?? Array.from(uploads.values()).at(-1);
}
let generation = 0;
let busy = false;

function refresh() {
  const hasFile = !!file.files?.length;
  file.disabled = days.disabled = clear.disabled = remove.disabled = busy;
  color.disabled = caption.disabled = busy || !hasFile;
  quality.disabled = busy || !hasFile;
  const stored = selected();
  const saved = stored?.caption === caption.value ? stored.share : undefined;
  const target = deletionTarget();
  savedActions.hidden = !target;
  remove.textContent =
    target && !stored
      ? "이전 사진 삭제 (" + target.description + ")"
      : "사진 삭제";
  upload.textContent = stored
    ? "문구 수정 및 새 링크 만들기"
    : "사진 업로드 및 링크 만들기";
  upload.hidden = !hasFile || !!saved;
  upload.disabled = busy || !prepared;
  line.textContent = hasFile ? caption.value : "";
  anchor("common").href = (language.value === "ko" ? "/ko" : "") + afterPath;
  result.hidden = hasFile && !saved;
  if (result.hidden) {
    link.value = "";
    anchor("guest").removeAttribute("href");
    anchor("card").removeAttribute("href");
    return;
  }
  const urls = saved
    ? sharedLinks(location.origin, language.value, saved.token)
    : cardLinks(location.origin, language.value, "", "");
  link.value = anchor("guest").href =
    destination.value === "after" ? urls.after : urls.guest;
  anchor("card").href = urls.preview;
  document.getElementById("length")!.textContent =
    "링크 길이 " + link.value.length + " / 1000자";
}

async function prepare() {
  const current = ++generation;
  prepared = undefined;
  if (preview.src) URL.revokeObjectURL(preview.src);
  preview.removeAttribute("src");
  status.textContent = "";
  refresh();
  const source = file.files?.[0];
  if (!source) return;
  status.textContent = "사진 준비 중…";
  try {
    const blob = await preparePhoto(
      source,
      presets[quality.selectedIndex],
      color.value,
    );
    if (current !== generation) return;
    prepared = blob;
    preview.src = URL.createObjectURL(blob);
    status.textContent = "";
    refresh();
  } catch (error) {
    if (current === generation)
      status.textContent =
        error instanceof Error && error.message === "resolution"
          ? "원본은 최대 4608×3456 화소까지 지원합니다. iPhone 5s를 선택해 주세요."
          : error instanceof Error && error.message === "size"
            ? imageError(new Error("413"))
            : "32MB 이하 JPG, PNG, WebP 사진을 선택해 주세요. 변환 후 최대 8MB입니다.";
  }
}

file.onchange = () => {
  uploads.clear();
  void prepare();
};
quality.onchange = color.onchange = prepare;
language.onchange = destination.onchange = refresh;
caption.oninput = days.onchange = () => {
  status.textContent = "";
  refresh();
};
upload.onclick = async () => {
  if (!prepared || busy) return;
  busy = true;
  refresh();
  const previous = selected();
  status.textContent = previous ? "문구 저장 중…" : "업로드 중…";
  try {
    const saved = await uploadImage(
      prepared,
      {
        type: "welcome",
        days: Number(days.value) as 7 | 14 | 30,
        caption: caption.value,
      },
      previous?.share,
    );
    uploads.set(variant(), {
      share: saved,
      caption: caption.value,
      revised: !!previous,
      description: [
        quality.value,
        color.selectedOptions[0].text,
        days.value + "일",
      ].join(" · "),
    });
    status.textContent =
      (previous ? "문구 수정 완료 · " : "업로드 완료 · ") +
      new Date(saved.expires * 1000).toLocaleString("ko-KR") +
      "까지";
  } catch (error) {
    status.textContent = imageError(error);
  } finally {
    busy = false;
    refresh();
  }
};
remove.onclick = async () => {
  const saved = deletionTarget();
  if (
    !saved ||
    busy ||
    !confirm(
      saved.description +
        " 사진을 삭제하면 이 사진을 공유한 모든 링크에서 사라집니다. 삭제할까요?",
    )
  )
    return;
  busy = true;
  refresh();
  try {
    await deleteImage("welcome", saved.share.key, saved.revised);
    for (const [id, item] of uploads) if (item === saved) uploads.delete(id);
    status.textContent = "사진을 삭제했습니다.";
  } catch (error) {
    status.textContent = imageError(error);
  } finally {
    busy = false;
    refresh();
  }
};
clear.onclick = () => {
  uploads.clear();
  color.selectedIndex = 0;
  quality.selectedIndex = presets.findIndex((preset) => preset.isDefault);
  days.value = "14";
  file.value = caption.value = "";
  void prepare();
  file.focus();
};
document.getElementById("copy")!.onclick = async () => {
  const value = link.value;
  try {
    await navigator.clipboard.writeText(value);
    if (link.value === value) status.textContent = "링크를 복사했어요.";
  } catch {
    if (link.value !== value) return;
    link.select();
    status.textContent = "선택된 링크를 직접 복사해 주세요.";
  }
};
void prepare();
