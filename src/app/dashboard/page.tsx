import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import SetupNotice from "@/components/SetupNotice";
import DashboardClient from "@/components/DashboardClient";
import { GAME_INFO, monthKeyLagos, monthLabel } from "@/lib/game";
import { getGameSettings } from "@/lib/settings";
import { isAdminEmail } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!isSupabaseConfigured) return <SetupNotice />;
  const supabase = await createClient();
  if (!supabase) return <SetupNotice />;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const monthKey = monthKeyLagos();
  const settings = await getGameSettings(supabase);
  const game = GAME_INFO[settings.currentGame];
  const [{ data: profile }, { data: myResults }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).single(),
    supabase
      .from("results")
      .select("*")
      .eq("user_id", user.id)
      .eq("month_key", monthKey)
      .order("created_at", { ascending: false }),
  ]);
  const displayName =
    profile?.display_name ??
    (user.user_metadata?.display_name as string | undefined) ??
    user.email?.split("@")[0] ??
    "Player";
  const rows = myResults ?? [];
  const totalPoints = rows.reduce((s, r) => s + r.points, 0);
  const wins = rows.filter((r) => r.is_winner).length;

  return (
    <>
      <section className="card">
        <span className={`pill ${game.elimination ? "red" : "blue"}`}>Game of the week</span>
        <h2 style={{ marginTop: 10 }}>{game.name}</h2>
        <p className="muted">
          {game.howTo}
          {settings.currentGame !== "royal_rumble" &&
            ` ${settings.roundsPerMatch} rounds per match, highest total wins.`}
        </p>
        <p className="muted">
          Every point feeds the monthly leaderboard, which resets when a new month starts
          (Africa/Lagos).
        </p>
        {isAdminEmail(user.email) && (
          <Link className="btn small yellow" href="/admin">
            Admin: change game of the week
          </Link>
        )}
      </section>
      <DashboardClient displayName={displayName} isAdmin={isAdminEmail(user.email)} />
      <section className="card">
        <h2>Your {monthLabel(monthKey)}</h2>
        <div className="row">
          <span className="pill blue">{rows.length} matches</span>
          <span className="pill green">{totalPoints} points</span>
          <span className="pill yellow">{wins} wins</span>
        </div>
        {rows.length === 0 ? (
          <p className="muted">No matches yet this month. Your first result will land here.</p>
        ) : (
          <table className="board">
            <thead>
              <tr><th>Date</th><th>Game</th><th>Place</th><th>Points</th><th>Correct</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, 10).map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.created_at).toLocaleDateString("en-GB")}</td>
                  <td>{r.game_type && r.game_type in GAME_INFO ? GAME_INFO[r.game_type as keyof typeof GAME_INFO].name : "Logo Clash"}</td>
                  <td>{r.is_winner ? "👑 1st" : `#${r.placement}`}</td>
                  <td className="mono">{r.points}</td>
                  <td className="mono">{r.correct_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p style={{ marginTop: 14 }}>
          <Link href="/leaderboard">See the full monthly leaderboard →</Link>
        </p>
      </section>
    </>
  );
}
