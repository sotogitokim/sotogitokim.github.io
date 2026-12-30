import { adminToken, finishQuery } from "./auth";
import { callFunction } from "../shared/functions";
const errors: Record<string, string> = {
  stale: "다른 화면에서 변경한 예약입니다. 다시 열어 주세요.",
  missing: "예약 또는 사진을 찾을 수 없습니다.",
  expired: "보관 기한이 지난 예약은 수정할 수 없습니다.",
  images: "첨부 사진을 먼저 삭제해 주세요.",
  migration: "캘린더 SQL 적용 여부를 확인해 주세요.",
  database: "날짜, 금액 및 DB 설정을 확인해 주세요.",
  storage: "R2 파일 처리에 실패했습니다.",
  image: "사진 형식이나 해상도를 확인해 주세요.",
  size: "파일 또는 입력 내용이 너무 큽니다.",
};
export async function request(op: string, data: object, signal?: AbortSignal) {
  const token = await adminToken();
  if (!token) throw Error("다시 로그인해 주세요.");
  const res = await callFunction(
    "calendar?op=" + op,
    data instanceof Blob ? data : JSON.stringify(data),
    token,
    {},
    signal,
  ).catch(() => {
    throw Error(
      "캘린더 서버에 연결되지 않았습니다. 네트워크와 calendar 함수 배포를 확인해 주세요.",
    );
  });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw Error(
      errors[error] ??
        (res.status === 401 || res.status === 403
          ? "관리자 로그인을 확인해 주세요."
          : "calendar 함수 배포와 서버 연결을 확인해 주세요."),
    );
  }
  if (op === "month" || op === "stats") finishQuery(true);
  return op === "image" ? res.blob() : res.json();
}
export function kst() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}
export type Currency = "KRW" | "USD";
export function money(n: number | null, currency: Currency) {
  if (n == null) return "—";
  return currency === "USD"
    ? "US$" +
        n.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
    : n.toLocaleString("ko-KR", { maximumFractionDigits: 0 }) + "원";
}
