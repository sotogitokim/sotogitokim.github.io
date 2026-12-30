import { adminEndpoint } from "../_shared/auth.ts";
import { env } from "../_shared/http.ts";
import { bucketClient } from "../_shared/storage.ts";

const tables = {
  appointments: "id,booking_code,scheduled_at",
  appointment_customers: "appointment_id",
  appointment_tattoos: "id,appointment_id",
  appointment_images: "id,object_key",
  appointment_consents: "appointment_id",
  age_statistics: "year,month,age_group,booking_count",
};

async function database() {
  return await Promise.all(
    Object.entries(tables).map(async ([table, columns]) => {
      let result = "서버 설정 확인";
      try {
        const key = env("SUPABASE_SERVICE_ROLE_KEY");
        const url = env("SUPABASE_URL") + "/rest/v1/" + table;
        result = "연결 실패";
        const res = await fetch(url + "?select=" + columns + "&limit=0", {
          method: "HEAD",
          redirect: "error",
          signal: AbortSignal.timeout(8000),
          headers: { apikey: key, Authorization: "Bearer " + key },
        });
        result = res.ok ? "성공" : "실패 (HTTP " + res.status + ")";
      } catch { /* 서버 오류 본문은 반환하지 않는다. */ }
      return [table, result];
    }),
  );
}

async function storage() {
  const result: Record<string, string> = {
    "설정": "버킷과 R2 키 확인",
    "쓰기": "미실행",
    "읽기 및 내용 비교": "미실행",
    "삭제 확인": "미실행",
  };
  try {
    const { client, base } = bucketClient("R2_BOOKING_BUCKET");
    if (!base.endsWith("/everything-donut-booking")) return result;
    result["설정"] = "성공";
    const key = "diagnostics/" + crypto.randomUUID() + ".txt";
    const payload = crypto.randomUUID();
    const request = (method: string) =>
      client.fetch(base + "/" + key, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        ...(method === "PUT"
          ? {
            body: payload,
            headers: { "If-None-Match": "*", "Cache-Control": "no-store" },
          }
          : {}),
      });
    let cleanup = true;
    try {
      result["쓰기"] = "연결 실패";
      const put = await request("PUT");
      cleanup = put.ok || put.status >= 500;
      result["쓰기"] = put.ok ? "성공" : "실패 (HTTP " + put.status + ")";
      await put.body?.cancel();
      if (put.ok) {
        result["읽기 및 내용 비교"] = "실패";
        const get = await request("GET");
        if (await get.text() === payload && get.ok) {
          result["읽기 및 내용 비교"] = "성공";
        }
      }
    } finally {
      if (cleanup) {
        result["삭제 확인"] = "R2에서 확인 필요 · " + key;
        const del = await request("DELETE");
        await del.body?.cancel();
        if (del.ok && (await request("HEAD")).status === 404) {
          result["삭제 확인"] = "성공";
        }
      }
    }
  } catch { /* 실패한 단계만 표시한다. */ }
  return Object.entries(result);
}

export const handler = adminEndpoint(async () => {
  const [db, r2] = await Promise.all([database(), storage()]);
  return Response.json({ db, r2 });
});
Deno.serve(handler);
