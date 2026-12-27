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
  const session = (await auth?.getSession())?.data.session;
  if (!session) throw new Error("Login required");
  return session.access_token;
}

export async function isAdmin() {
  try {
    const token = await adminToken();
    const response = await callFunction("admin-session", null, token);
    return response.ok && (await response.json()).admin === true;
  } catch {
    return false;
  }
}

export async function logout() {
  if (!auth) return;
  const { error } = await auth.signOut({ scope: "local" });
  if (error) throw error;
}
