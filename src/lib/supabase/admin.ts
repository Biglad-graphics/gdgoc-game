import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

// Server-only client. The service role key bypasses RLS, so this must only
// be used in route handlers AFTER verifying the caller's session and role
// (host / picked player / etc.). Never import this into client components.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
