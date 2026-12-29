export const MAX_ROUNDS = 15;
export const BASE_POINTS = 500;
export const MAX_SPEED_BONUS = 500;
export const DEFAULT_ROUNDS_PER_MATCH = 10;

export type GameType = "logo_clash" | "tech_trivia" | "three_images" | "royal_rumble";

export const GAME_TYPES: GameType[] = [
  "logo_clash",
  "tech_trivia",
  "three_images",
  "royal_rumble",
];

export function isGameType(value: unknown): value is GameType {
  return typeof value === "string" && (GAME_TYPES as string[]).includes(value);
}

export const GAME_INFO: Record<
  GameType,
  { name: string; tagline: string; howTo: string; elimination: boolean }
> = {
  logo_clash: {
    name: "Logo Clash",
    tagline: "Guess the blurred logo",
    howTo:
      "One blurred logo drops for everybody at the same time and sharpens as the timer runs. Pick the right brand from 4 options — faster correct answers score more. Wrong pick or no answer scores 0 for that round, but you stay in the game.",
    elimination: false,
  },
  tech_trivia: {
    name: "Tech Trivia",
    tagline: "GDG & dev knowledge questions",
    howTo:
      "A tech question drops for everybody at the same time. Pick the right answer from 4 options — faster correct answers score more. Wrong pick or no answer scores 0 for that round, but you stay in the game.",
    elimination: false,
  },
  three_images: {
    name: "3 Images, 1 Tech Word",
    tagline: "Three logos, one hidden tech word",
    howTo:
      "Three clue logos appear together — together they hint at one tech word. Pick that word from 4 options — faster correct answers score more. Wrong pick or no answer scores 0 for that round, but you stay in the game.",
    elimination: false,
  },
  royal_rumble: {
    name: "Royal Rumble — Techie Rumble",
    tagline: "Elimination mode: last techie standing",
    howTo:
      "Fast 10-second rounds mixing blurred logos and trivia. Wrong pick or no answer and you are ELIMINATED. Last player standing wins the rumble.",
    elimination: true,
  },
};

export type GameSettings = {
  currentGame: GameType;
  roundsPerMatch: number;
  updatedAt: string | null;
  updatedBy: string | null;
  /** True when game_settings is missing (migration not run yet); defaults used. */
  migrationNeeded: boolean;
};

export const DEFAULT_SETTINGS: GameSettings = {
  currentGame: "logo_clash",
  roundsPerMatch: DEFAULT_ROUNDS_PER_MATCH,
  updatedAt: null,
  updatedBy: null,
  migrationNeeded: true,
};

/**
 * Round timer. Normal games: 20s early, tightening to a 12s floor, and
 * nobody is ever eliminated. Royal Rumble: flat fast 10s elimination rounds.
 */
export function roundDurationMs(roundNumber: number, gameType: GameType = "logo_clash"): number {
  if (gameType === "royal_rumble") return 10_000;
  const seconds = Math.max(12, 20 - Math.floor((roundNumber - 1) / 2) * 2);
  return seconds * 1000;
}

export function pointsForCorrect(responseMs: number, durationMs: number): number {
  const remaining = Math.max(0, durationMs - responseMs);
  return BASE_POINTS + Math.round((MAX_SPEED_BONUS * remaining) / durationMs);
}

/** Lagos calendar date parts, regardless of where the server runs. */
function lagosDateParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** Month key (YYYY-MM) in Africa/Lagos time, so the monthly race flips at
 *  midnight Lagos time regardless of where the server runs. A new month_key
 *  means a fresh leaderboard — that is the monthly reset. */
export function monthKeyLagos(date: Date = new Date()): string {
  const { year, month } = lagosDateParts(date);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** ISO week key (YYYY-Www) for the Africa/Lagos calendar date,
 *  e.g. 2026-W52. Weeks start on Monday (ISO 8601). */
export function weekKeyLagos(date: Date = new Date()): string {
  const { year, month, day } = lagosDateParts(date);
  // Work in UTC on the Lagos calendar date to avoid timezone drift.
  const d = new Date(Date.UTC(year, month - 1, day));
  // Move to the Thursday of this week; its year is the ISO week-year.
  const dayNum = d.getUTCDay() || 7; // Mon=1 … Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

export function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

export type Room = {
  id: string;
  code: string;
  host_id: string;
  phase: "lobby" | "round_active" | "round_reveal" | "finished";
  current_round: number;
  match_id: string | null;
  winner_id: string | null;
  winner_name: string | null;
  /** Stamped at room creation from admin settings; may be absent pre-migration. */
  game_type?: GameType | null;
  created_at: string;
};

export type RoomPlayer = {
  room_id: string;
  user_id: string;
  display_name: string;
  is_host: boolean;
  alive: boolean;
  points: number;
  correct_count: number;
  fastest_ms: number | null;
  eliminated_round: number | null;
  placement: number | null;
  joined_at: string;
};

export type Round = {
  id: string;
  room_id: string;
  match_id: string;
  round_number: number;
  game_type?: GameType | null;
  prompt?: string | null;
  image_slugs?: string[] | null;
  logo_slug: string | null;
  hint: string;
  category: string;
  options: string[];
  correct_answer: string | null; // only set at reveal time
  started_at: string;
  ends_at: string;
  duration_ms: number;
  status: "active" | "revealed";
};

export type Answer = {
  id: string;
  round_id: string;
  room_id: string;
  user_id: string;
  choice: string;
  is_correct: boolean;
  points: number;
  response_ms: number;
  created_at: string;
};
