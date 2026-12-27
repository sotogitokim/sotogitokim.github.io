import { adminToken } from "./auth";
import { callFunction } from "../shared/functions";

type Upload = { type: "welcome"; days: 7 | 14 | 30; caption: string };
export type Share = { token: string; key: string; expires: number };

const errors: Record<number, string> = {
  400: "사진 형식 또는 보관 기간을 확인해 주세요.",
  401: "로그인이 만료됐습니다. 다시 로그인해 주세요.",
  403: "관리자 권한 또는 공유 링크를 확인해 주세요.",
  409: "문구를 저장할 수 없습니다. 잠시 후 다시 시도해 주세요.",
  410: "사진 보관 기간이 만료됐습니다.",
  413: "변환한 사진이 8MB를 초과합니다. 더 작은 사진을 선택해 주세요.",
  415: "지원하지 않는 이미지 형식입니다.",
  429: "요청이 많습니다. 잠시 후 다시 시도해 주세요.",
  502: "사진 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.",
  503: "서버 설정 또는 서비스 상태를 확인해 주세요.",
};

export function imageError(error: unknown) {
  if (error instanceof Error) {
    const message = errors[Number(error.message)];
    if (message) return message;
  }
  return "서버와 통신하지 못했습니다. 네트워크 연결을 확인해 주세요.";
}

async function request(
  name: string,
  body: Blob | string,
  headers: Record<string, string>,
) {
  const token = await adminToken();
  if (!token) throw new Error("401");
  const res = await callFunction(name, body, token, headers);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export async function uploadImage(
  image: Blob,
  options: Upload,
  previous?: Share,
): Promise<Share> {
  const result = await request("upload-image", previous?.token ?? image, {
    "Content-Type": previous ? "text/plain" : image.type,
    "X-Image-Type": options.type,
    "X-Days": String(options.days),
    "X-Caption": btoa(
      String.fromCharCode(...new TextEncoder().encode(options.caption)),
    ),
  });
  if (!result.token || !result.key || !Number.isFinite(result.expires))
    throw new Error("upload");
  return result;
}
export async function deleteImage(
  type: Upload["type"],
  key: string,
  revised: boolean,
) {
  await request("delete-image", JSON.stringify({ type, key, revised }), {
    "Content-Type": "application/json",
  });
}
