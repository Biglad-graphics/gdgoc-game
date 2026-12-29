import {
  DEFAULT_SETTINGS,
  isGameType,
  type GameSettings,
} from "@/lib/game";

// Reads the single-row game_settings table through any Supabase client
// (anon/user client for pages — RLS allows authenticated reads — or the
// service-role client in API routes). If the table/row is missing because
// the weekly-games migration has not been run yet, fall back to defaults
// (Logo Clash, 10 rounds) instead of crashing.
type SettingsClient = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};

export async function getGameSettings(client: SettingsClient): Promise<GameSettings> {
  try {
    const { data, error } = await client
      .from("game_settings")
      .select("current_game, rounds_per_match, updated_at, updated_by")
      .eq("id", 1)
      .single();
    if (error || !data) return { ...DEFAULT_SETTINGS };
    return {
      currentGame: isGameType(data.current_game) ? data.current_game : "logo_clash",
      roundsPerMatch:
        Number.isInteger(data.rounds_per_match) && data.rounds_per_match > 0
          ? Math.min(data.rounds_per_match, 15)
          : DEFAULT_SETTINGS.roundsPerMatch,
      updatedAt: data.updated_at ?? null,
      updatedBy: data.updated_by ?? null,
      migrationNeeded: false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
