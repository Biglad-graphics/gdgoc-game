export const MAX_ROUNDS = 15;
export const BASE_POINTS = 500;
export const MAX_SPEED_BONUS = 500;

/** Round timer: 20s early, tightens as rounds pass. 10s sudden death only
 *  once a match is underway (round 5+) and 4 or fewer remain, so small
 *  lobbies don't start the whole game on a 10s clock. */
export function roundDurationMs(roundNumber: number, aliveCount: number): number {
  if (aliveCount <= 4 && roundNumber >= 5) return 10_000;
  const seconds = Math.max(12, 20 - Math.floor((roundNumber - 1) / 2) * 2);
  return seconds * 1000;
}

export function pointsForCorrect(responseMs: number, durationMs: number): number {
  const remaining = Math.max(0, durationMs - responseMs);
  return BASE_POINTS + Math.round((MAX_SPEED_BONUS * remaining) / durationMs);
}

/** Month key (YYYY-MM) in Africa/Lagos time, so the monthly race flips at
 *  midnight Lagos time regardless of where the server runs. */
export function monthKeyLagos(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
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
  logo_slug: string;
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
