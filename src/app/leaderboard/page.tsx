import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import SetupNotice from "@/components/SetupNotice";
import { GAME_INFO, GAME_TYPES, monthKeyLagos, monthLabel, type GameType } from "@/lib/game";

export const dynamic = "force-dynamic";

type Row = {
  user_id: string;
  display_name: string;
  points: number;
  correct_count: number;
  fastest_ms: number | null;
  is_winner: boolean;
  game_type?: string | null;
};

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!isSupabaseConfigured) return <SetupNotice />;
  const supabase = await createClient();
  if (!supabase) return <SetupNotice />;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const currentMonth = monthKeyLagos();
  const { month } = await searchParams;
  const selected = month && /^\d{4}-\d{2}$/.test(month) ? month : currentMonth;

  const { data: monthRows } = await supabase.from("results").select("month_key");
  const months = Array.from(
    new Set([currentMonth, ...((monthRows ?? []).map((r) => r.month_key as string))]),
  ).sort().reverse();

  let { data, error } = (await supabase
    .from("results")
    .select("user_id, display_name, points, correct_count, fastest_ms, is_winner, game_type")
    .eq("month_key", selected)) as { data: Row[] | null; error: unknown };
  if (error) {
    // Pre-migration schema has no game_type column yet.
    ({ data } = (await supabase
      .from("results")
      .select("user_id, display_name, points, correct_count, fastest_ms, is_winner")
      .eq("month_key", selected)) as { data: Row[] | null });
  }
  const results = (data ?? []) as Row[];

  const byUser = new Map<
    string,
    {
      name: string; points: number; wins: number; matches: number; correct: number;
      fastest: number | null; byGame: Partial<Record<GameType, number>>;
    }
  >();
  for (const r of results) {
    const cur =
      byUser.get(r.user_id) ??
      { name: r.display_name, points: 0, wins: 0, matches: 0, correct: 0, fastest: null, byGame: {} };
    cur.name = r.display_name;
    cur.points += r.points;
    const gt: GameType =
      r.game_type && (GAME_TYPES as string[]).includes(r.game_type)
        ? (r.game_type as GameType)
        : "logo_clash";
    cur.byGame[gt] = (cur.byGame[gt] ?? 0) + r.points;
    cur.wins += r.is_winner ? 1 : 0;
    cur.matches += 1;
    cur.correct += r.correct_count;
    if (r.fastest_ms !== null) {
      cur.fastest = cur.fastest === null ? r.fastest_ms : Math.min(cur.fastest, r.fastest_ms);
    }
    byUser.set(r.user_id, cur);
  }
  const standings = Array.from(byUser.entries())
    .map(([userId, s]) => ({ userId, ...s }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.wins - a.wins ||
        b.correct - a.correct ||
        (a.fastest ?? Infinity) - (b.fastest ?? Infinity),
    );

  const isCompletedMonth = selected < currentMonth;
  const champion = standings[0];

  return (
    <section className="card">
      <span className="pill red">Monthly Leaderboard</span>
      <h2 style={{ marginTop: 10 }}>{monthLabel(selected)}</h2>
      <p className="muted">
        Points from every weekly game accumulate here. The month flips at midnight
        Africa/Lagos time and a fresh board starts — past months stay viewable.
        {isCompletedMonth
          ? " This month is complete — the champion is crowned below."
          : " This month is still running — the leader below is on top for now."}
      </p>
      <div className="row" style={{ marginBottom: 14 }}>
        {months.map((m) => (
          <Link
            key={m}
            href={`/leaderboard?month=${m}`}
            className={`btn small ${m === selected ? "dark" : ""}`}
          >
            {monthLabel(m)}
          </Link>
        ))}
      </div>

      {standings.length === 0 ? (
        <p className="muted">No results yet for {monthLabel(selected)}. Play a match to get on the board.</p>
      ) : (
        <>
          {champion && (
            <div className="notice" style={{ textAlign: "center" }}>
              <span className="crown">👑</span>{" "}
              <strong>
                {isCompletedMonth ? "Monthly winner" : "Current leader"}: {champion.name}
              </strong>{" "}
              — {champion.points} points, {champion.wins} wins in {champion.matches} matches
            </div>
          )}
          <div className="table-wrap">
          <table className="board">
            <thead>
              <tr>
                <th>#</th><th>Player</th><th>Points</th><th>Wins</th><th>Matches</th><th>Correct</th><th>Fastest</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s, i) => (
                <tr key={s.userId} style={s.userId === user.id ? { fontWeight: 800 } : undefined}>
                  <td>{i === 0 ? "👑" : i + 1}</td>
                  <td>{s.name}{s.userId === user.id ? " (you)" : ""}</td>
                  <td className="mono">{s.points}</td>
                  <td className="mono">{s.wins}</td>
                  <td className="mono">{s.matches}</td>
                  <td className="mono">{s.correct}</td>
                  <td className="mono">{s.fastest !== null ? `${(s.fastest / 1000).toFixed(1)}s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <h3 style={{ marginTop: 24 }}>Points by game</h3>
          <div className="table-wrap">
            <table className="board">
              <thead>
                <tr>
                  <th>Player</th>
                  {GAME_TYPES.map((gt) => (
                    <th key={gt}>{GAME_INFO[gt].name}</th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((s) => (
                  <tr key={s.userId} style={s.userId === user.id ? { fontWeight: 800 } : undefined}>
                    <td>{s.name}{s.userId === user.id ? " (you)" : ""}</td>
                    {GAME_TYPES.map((gt) => (
                      <td key={gt} className="mono">{s.byGame[gt] ?? 0}</td>
                    ))}
                    <td className="mono">{s.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
