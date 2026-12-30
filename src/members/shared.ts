import { callFunction } from "../shared/functions";
export type Member = { serial_number: string; name: string; image: string };
export type Detail = { minimum_length: number; description: string };
export async function api(
  op: string,
  token?: string,
  body: FormData | null = null,
) {
  const res = await callFunction("members?op=" + op, body, token);
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    const messages: Record<string, string> = {
      duplicate: "이미 등록된 번호입니다.",
      stale: "변경된 정보가 있습니다. 새로고침해 주세요.",
      storage: "이미지 저장에 실패했습니다.",
      size: "파일 또는 본문이 너무 큽니다.",
      missing: "멤버를 찾을 수 없습니다.",
    };
    throw Error(
      messages[error] ?? "처리하지 못했습니다. 연결과 입력값을 확인해 주세요.",
    );
  }
  return res.json();
}
export function card(member: Member, admin = false) {
  const el = document.createElement(admin ? "button" : "a");
  el.className = "specimen";
  el.dataset.serial = member.serial_number;
  if (el instanceof HTMLAnchorElement) el.href = "#" + member.serial_number;
  const number = document.createElement("i"),
    name = document.createElement("span"),
    img = document.createElement("img");
  number.textContent = "(" + member.serial_number + ")";
  name.textContent = member.name;
  img.alt = member.name;
  img.loading = "lazy";
  img.draggable = false;
  img.src = member.image;
  el.append(number, name, img);
  return el;
}
