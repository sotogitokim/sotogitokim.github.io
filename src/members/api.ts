import { callFunction } from "../shared/functions";
export async function api(
  op: string,
  token?: string,
  body: BodyInit | null = null,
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

export type Page<T> = { rows: T[]; more: boolean };
