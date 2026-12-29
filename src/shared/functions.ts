export const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL?.replace(
  /\/$/,
  "",
);
export const publicKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function callFunction(
  name: string,
  body: BodyInit | null,
  token?: string,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) {
  if (!supabaseUrl || !publicKey)
    throw new Error("Supabase configuration missing");
  const url = new URL(supabaseUrl + "/functions/v1/" + name);
  // Match this project's DB region without adding another CORS request header.
  if (
    url.hostname === "tpvtawazozckceytfcbl.supabase.co" &&
    (name === "admin-session" || name.startsWith("calendar?"))
  ) {
    url.searchParams.set("forceFunctionRegion", "ap-northeast-2");
  }
  return fetch(url, {
    method: "POST",
    body,
    signal,
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: {
      apikey: publicKey,
      ...headers,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  });
}
