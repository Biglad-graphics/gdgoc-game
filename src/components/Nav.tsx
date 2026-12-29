import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isAdminEmail } from "@/lib/admin";

export default async function Nav() {
  let showAdmin = false;
  if (isSupabaseConfigured) {
    try {
      const supabase = await createClient();
      const { data } = (await supabase?.auth.getClaims()) ?? { data: null };
      showAdmin = isAdminEmail(data?.claims?.email as string | undefined);
    } catch {
      showAdmin = false;
    }
  }
  return (
    <header className="top">
      <Link href="/" className="brand">
        <span className="brackets" aria-hidden>
          <span className="b1">&lt;</span>
          <span className="b2">&lt;</span>
          <span className="b3">&gt;</span><span className="b4">&gt;</span>
        </span>
        <span>
          GDGoC Weekly Game
          <small>GDG on Campus FUNAAB</small>
        </span>
      </Link>
      <nav className="topnav">
        <Link href="/leaderboard">Leaderboard</Link>
        <Link href="/dashboard">Play</Link>
        {showAdmin && <Link href="/admin">Admin</Link>}
      </nav>
    </header>
  );
}
