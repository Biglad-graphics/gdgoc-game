import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminEmail } from "@/lib/admin";
import { getGameSettings } from "@/lib/settings";
import { isGameType, monthKeyLagos } from "@/lib/game";

// Admin settings API. Every request verifies the caller's session email
// against ADMIN_EMAIL server-side before reading stats or writing settings
// with the service-role client. Non-admins get 403 and nothing changes.

async function requireAdmin() {
  const supabase = await createClient();
  if (!supabase) {
    return { error: NextResponse.json({ error: "Supabase is not configured yet." }, { status: 503 }) };
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "You must be logged in." }, { status: 401 }) };
  if (!isAdminEmail(user.email)) {
    return { error: NextResponse.json({ error: "Admin only." }, { status: 403 }) };
  }
  const admin = createAdminClient();
  if (!admin) {
    return {
      error: NextResponse.json(
        { error: "Server is missing SUPABASE_SERVICE_ROLE_KEY. See README setup." },
        { status: 503 },
      ),
    };
  }
  return { user, admin };
}

export async function GET() {
  const gate = await requireAdmin();
  if (gate.error) return gate.error;
  const { admin } = gate;

  const settings = await getGameSettings(admin);
  const monthKey = monthKeyLagos();
  const [{ count: profileCount }, { data: monthResults }] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("results").select("user_id, match_id").eq("month_key", monthKey),
  ]);
  const rows = monthResults ?? [];
  return NextResponse.json({
    settings,
    stats: {
      monthKey,
      totalPlayers: profileCount ?? 0,
      resultsThisMonth: rows.length,
      playersThisMonth: new Set(rows.map((r: { user_id: string }) => r.user_id)).size,
      matchesThisMonth: new Set(rows.map((r: { match_id: string }) => r.match_id)).size,
    },
  });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (gate.error) return gate.error;
  const { user, admin } = gate;

  const body = await req.json().catch(() => ({}));

  // Clear leaderboard data (admin only, explicit confirm required).
  if (body.action === "clear_leaderboard") {
    if (body.confirm !== "CLEAR") {
      return NextResponse.json({ error: "Confirmation required." }, { status: 400 });
    }
    const scope = body.scope === "all" ? "all" : "month";
    const monthKey = monthKeyLagos();
    const query =
      scope === "all"
        ? admin.from("results").delete({ count: "exact" }).neq("id", "00000000-0000-0000-0000-000000000000")
        : admin.from("results").delete({ count: "exact" }).eq("month_key", monthKey);
    const { error, count } = await query.select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, scope, monthKey, deleted: count ?? 0 });
  }

  const currentGame = body.currentGame;
  const roundsPerMatch = Number(body.roundsPerMatch);
  if (!isGameType(currentGame)) {
    return NextResponse.json({ error: "Pick a valid game." }, { status: 400 });
  }
  if (![5, 10, 15].includes(roundsPerMatch)) {
    return NextResponse.json({ error: "Rounds per match must be 5, 10 or 15." }, { status: 400 });
  }

  const { error } = await admin.from("game_settings").upsert(
    {
      id: 1,
      current_game: currentGame,
      rounds_per_match: roundsPerMatch,
      updated_at: new Date().toISOString(),
      updated_by: user.email,
    },
    { onConflict: "id" },
  );
  if (error) {
    const migrationMissing = /game_settings|relation|schema cache/.test(error.message);
    return NextResponse.json(
      {
        error: migrationMissing
          ? "game_settings table not found — run supabase/migrations/20261229000000_weekly_games_admin.sql in the Supabase SQL Editor first."
          : error.message,
      },
      { status: migrationMissing ? 409 : 500 },
    );
  }
  return NextResponse.json({ ok: true, settings: await getGameSettings(admin) });
}
