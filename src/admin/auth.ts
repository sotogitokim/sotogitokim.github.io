import { createClient } from "@supabase/supabase-js";
import { callFunction, publicKey, supabaseUrl } from "../shared/functions";

export const auth =
  supabaseUrl && publicKey
    ? createClient(supabaseUrl, publicKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      }).auth
    : null;

export async function adminToken() {
  const session = await auth?.getSession();
  if (!session || session.error) throw new Error("session");
  return session.data.session?.access_token;
}

export async function adminAccess() {
  try {
    const token = await adminToken();
    if (!token) return "denied";
    const response = await callFunction("admin-session", null, token);
    if (response.status === 401 || response.status === 403) return "denied";
    if (response.ok && (await response.json()).admin === true) return "allowed";
  } catch {
    // A failed request does not invalidate a session.
  }
  return "unavailable";
}

export async function logout() {
  if (!auth) return;
  const { error } = await auth.signOut({ scope: "local" });
  if (error) throw error;
}
