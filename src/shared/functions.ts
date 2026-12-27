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
) {
  if (!supabaseUrl || !publicKey)
    throw new Error("Supabase configuration missing");
  return fetch(supabaseUrl + "/functions/v1/" + name, {
    method: "POST",
    body,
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
