import { preparePhoto, presets } from "./club-photo";
import { uploadImage, deleteImage } from "./images";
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
let saved: Awaited<ReturnType<typeof uploadImage>> | undefined;
let generation = 0;
let busy = false;

function refresh() {
  const hasFile = !!file.files?.length;
  file.disabled = days.disabled = clear.disabled = remove.disabled = busy;
  color.disabled = caption.disabled = busy || !hasFile;
  quality.disabled = busy || !hasFile;
  upload.hidden = !hasFile || !!saved;
  upload.disabled = busy || !prepared;
  remove.hidden = !saved;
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
  prepared = saved = undefined;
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
          : "32MB 이하 JPG, PNG, WebP 사진을 선택해 주세요. 변환 후 최대 8MB입니다.";
  }
}

file.onchange = quality.onchange = color.onchange = prepare;
language.onchange = destination.onchange = refresh;
caption.oninput = days.onchange = () => {
  saved = undefined;
  status.textContent = "";
  refresh();
};
upload.onclick = async () => {
  if (!prepared || busy) return;
  busy = true;
  refresh();
  status.textContent = "업로드 중…";
  try {
    saved = await uploadImage(prepared, {
      type: "welcome",
      days: Number(days.value) as 7 | 14 | 30,
      caption: caption.value,
    });
    status.textContent =
      "업로드 완료 · " +
      new Date(saved.expires * 1000).toLocaleString("ko-KR") +
      "까지";
  } catch {
    status.textContent =
      "업로드하지 못했습니다. 로그인 상태와 사진을 확인해 주세요.";
  } finally {
    busy = false;
    refresh();
  }
};
remove.onclick = async () => {
  if (
    !saved ||
    busy ||
    !confirm(
      "이 사진을 삭제하면 받은 링크에서도 사진이 사라집니다. 삭제할까요?",
    )
  )
    return;
  busy = true;
  refresh();
  try {
    await deleteImage("welcome", saved.key);
    saved = undefined;
    status.textContent = "사진을 삭제했습니다.";
  } catch {
    status.textContent = "삭제하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    busy = false;
    refresh();
  }
};
clear.onclick = () => {
  color.selectedIndex = quality.selectedIndex = 0;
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
