import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { LOGOS } from "@/lib/logos";
import { THREE_IMAGES_PUZZLES, TRIVIA_QUESTIONS } from "@/lib/questions";
import { getGameSettings } from "@/lib/settings";
import { isAdminEmail } from "@/lib/admin";
import {
  GAME_INFO,
  MAX_ROUNDS,
  isGameType,
  monthKeyLagos,
  pointsForCorrect,
  roundDurationMs,
  weekKeyLagos,
  type GameType,
  type Room,
  type RoomPlayer,
} from "@/lib/game";

// Server-authoritative game actions. The browser never writes game tables
// directly; every transition is validated here against the caller's session,
// then applied with the service-role client (RLS bypass) so RLS can stay
// read-only for clients. Clients stay in sync via Supabase Realtime
// (postgres_changes on rooms / room_players / rounds / answers).

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function makeCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function getRoom(admin: Admin, roomId: string): Promise<Room | null> {
  const { data } = await admin.from("rooms").select("*").eq("id", roomId).single();
  return (data as Room) ?? null;
}

async function getPlayers(admin: Admin, roomId: string): Promise<RoomPlayer[]> {
  const { data } = await admin
    .from("room_players")
    .select("*")
    .eq("room_id", roomId)
    .order("joined_at", { ascending: true });
  return (data as RoomPlayer[]) ?? [];
}

async function displayName(admin: Admin, userId: string, fallback: string): Promise<string> {
  const { data } = await admin.from("profiles").select("display_name").eq("id", userId).single();
  return data?.display_name ?? fallback;
}

type RoundContent = {
  prompt: string | null;
  image_slugs: string[] | null;
  logo_slug: string | null;
  answer_name: string;
  hint: string;
  category: string;
  options: string[];
  /** Key used to avoid repeating content within a match. */
  usedKey: string;
};

function logoContent(usedKeys: Set<string>): RoundContent {
  const pool = LOGOS.filter((l) => !usedKeys.has(`logo:${l.slug}`));
  const logo = pool[Math.floor(Math.random() * pool.length)] ?? LOGOS[0];
  // Distractors: prefer same category so options feel plausible.
  const sameCat = shuffle(LOGOS.filter((l) => l.slug !== logo.slug && l.category === logo.category));
  const others = shuffle(LOGOS.filter((l) => l.slug !== logo.slug && l.category !== logo.category));
  const distractors = [...sameCat, ...others].slice(0, 3).map((l) => l.name);
  return {
    prompt: null,
    image_slugs: null,
    logo_slug: logo.slug,
    answer_name: logo.name,
    hint: logo.hint,
    category: logo.category,
    options: shuffle([logo.name, ...distractors]),
    usedKey: `logo:${logo.slug}`,
  };
}

function triviaContent(usedKeys: Set<string>): RoundContent {
  const pool = TRIVIA_QUESTIONS.filter((q) => !usedKeys.has(`trivia:${q.id}`));
  const q = pool[Math.floor(Math.random() * pool.length)] ?? TRIVIA_QUESTIONS[0];
  return {
    prompt: q.question,
    image_slugs: null,
    logo_slug: null,
    answer_name: q.answer,
    hint: q.hint,
    category: q.category,
    options: shuffle([q.answer, ...q.distractors]),
    usedKey: `trivia:${q.id}`,
  };
}

function threeImagesContent(usedKeys: Set<string>): RoundContent {
  const pool = THREE_IMAGES_PUZZLES.filter((z) => !usedKeys.has(`images:${z.id}`));
  const z = pool[Math.floor(Math.random() * pool.length)] ?? THREE_IMAGES_PUZZLES[0];
  return {
    prompt: "What tech word do these 3 images hint at?",
    image_slugs: [...z.imageSlugs],
    logo_slug: null,
    answer_name: z.answer,
    hint: z.hint,
    category: z.category,
    options: shuffle([z.answer, ...z.distractors]),
    usedKey: `images:${z.id}`,
  };
}

function roomGameType(room: Room): GameType {
  return isGameType(room.game_type) ? room.game_type : "logo_clash";
}

/** Create the next round for the room's game: same question for everyone,
 *  4 options, server timer. Content never repeats within a match. */
async function createRound(admin: Admin, room: Room, roundNumber: number) {
  const gameType = roomGameType(room);
  const { data: used } = await admin
    .from("rounds")
    .select("logo_slug, prompt, answer_name")
    .eq("match_id", room.match_id);
  // Reconstruct used-content keys from what previous rounds stored.
  const usedKeys = new Set<string>();
  for (const r of (used ?? []) as { logo_slug: string | null; prompt: string | null; answer_name: string }[]) {
    if (r.logo_slug) usedKeys.add(`logo:${r.logo_slug}`);
    const trivia = TRIVIA_QUESTIONS.find((q) => q.question === r.prompt);
    if (trivia) usedKeys.add(`trivia:${trivia.id}`);
    const puzzle = THREE_IMAGES_PUZZLES.find((z) => z.answer === r.answer_name);
    if (puzzle && r.prompt?.startsWith("What tech word")) usedKeys.add(`images:${puzzle.id}`);
  }

  let content: RoundContent;
  switch (gameType) {
    case "tech_trivia":
      content = triviaContent(usedKeys);
      break;
    case "three_images":
      content = threeImagesContent(usedKeys);
      break;
    case "royal_rumble":
      // Mixed bag: alternate-ish between blurred logos and trivia.
      content = Math.random() < 0.5 ? logoContent(usedKeys) : triviaContent(usedKeys);
      break;
    default:
      content = logoContent(usedKeys);
  }

  const duration = roundDurationMs(roundNumber, gameType);
  // 3s "get ready" buffer so every phone can render the round before the
  // clock starts; without it, sync lag eats into answering time.
  const startsAt = new Date(Date.now() + 3000);
  const base = {
    room_id: room.id,
    match_id: room.match_id,
    round_number: roundNumber,
    answer_name: content.answer_name,
    hint: content.hint,
    category: content.category,
    options: content.options,
    started_at: startsAt.toISOString(),
    ends_at: new Date(startsAt.getTime() + duration).toISOString(),
    duration_ms: duration,
    status: "active",
  };
  let { error } = await admin.from("rounds").insert({
    ...base,
    game_type: gameType,
    prompt: content.prompt,
    image_slugs: content.image_slugs,
    logo_slug: content.logo_slug,
  });
  if (error && /game_type|prompt|image_slugs|logo_slug/.test(error.message)) {
    // Pre-migration schema: only logo rounds fit. Fall back gracefully.
    const fallback = logoContent(usedKeys);
    ({ error } = await admin.from("rounds").insert({
      ...base,
      answer_name: fallback.answer_name,
      hint: fallback.hint,
      category: fallback.category,
      options: fallback.options,
      logo_slug: fallback.logo_slug,
    }));
  }
  if (error) throw new Error(error.message);
  await admin
    .from("rooms")
    .update({ phase: "round_active", current_round: roundNumber })
    .eq("id", room.id);
}

/** Reveal a round: award points. Only Royal Rumble eliminates
 *  wrong/no-answer players; normal games score 0 and play on. Idempotent. */
async function finalizeRound(admin: Admin, room: Room) {
  const { data: round } = await admin
    .from("rounds")
    .select("*")
    .eq("room_id", room.id)
    .eq("match_id", room.match_id)
    .eq("round_number", room.current_round)
    .single();
  if (!round || round.status !== "active") return;

  // Claim the transition so concurrent finalize calls don't double-apply.
  const { data: claimed } = await admin
    .from("rounds")
    .update({ status: "revealed", correct_answer: round.answer_name })
    .eq("id", round.id)
    .eq("status", "active")
    .select("id");
  if (!claimed || claimed.length === 0) return;

  const players = await getPlayers(admin, room.id);
  const { data: answers } = await admin.from("answers").select("*").eq("round_id", round.id);
  const byUser = new Map((answers ?? []).map((a: { user_id: string }) => [a.user_id, a]));

  const elimination = GAME_INFO[roomGameType(room)].elimination;
  const updates: PromiseLike<unknown>[] = [];
  for (const p of players.filter((x) => x.alive)) {
    const a = byUser.get(p.user_id) as
      | { is_correct: boolean; points: number; response_ms: number }
      | undefined;
    if (a?.is_correct) {
      updates.push(
        admin
        .from("room_players")
        .update({
          points: p.points + a.points,
          correct_count: p.correct_count + 1,
          fastest_ms:
            p.fastest_ms === null ? a.response_ms : Math.min(p.fastest_ms, a.response_ms),
        })
        .eq("room_id", room.id)
        .eq("user_id", p.user_id),
      );
    } else if (elimination) {
      // Royal Rumble: wrong choice or no answer before the timer eliminates.
      updates.push(
        admin
          .from("room_players")
          .update({ alive: false, eliminated_round: room.current_round })
          .eq("room_id", room.id)
          .eq("user_id", p.user_id),
      );
    }
    // Normal games: wrong/no answer = 0 points this round, nobody is out.
  }
  await Promise.all(updates);
  await admin.from("rooms").update({ phase: "round_reveal" }).eq("id", room.id);
}

function rankPlayers(players: RoomPlayer[], gameType: GameType): RoomPlayer[] {
  return [...players].sort((a, b) => {
    if (gameType === "royal_rumble") {
      const elimA = a.eliminated_round ?? Number.MAX_SAFE_INTEGER;
      const elimB = b.eliminated_round ?? Number.MAX_SAFE_INTEGER;
      if (elimB !== elimA) return elimB - elimA; // survived longer ranks higher
    }
    if (b.points !== a.points) return b.points - a.points;
    if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
    return (a.fastest_ms ?? Infinity) - (b.fastest_ms ?? Infinity);
  });
}

/** End the match: crown winner, assign placements, save monthly results. */
async function finishMatch(admin: Admin, room: Room) {
  const gameType = roomGameType(room);
  const players = await getPlayers(admin, room.id);
  const alive = players.filter((p) => p.alive);
  let winner: RoomPlayer;
  if (gameType === "royal_rumble" && alive.length === 1) {
    winner = alive[0];
  } else if (gameType === "royal_rumble" && alive.length === 0) {
    // Everyone eliminated in the same round: best of that final round's
    // eliminated players by points, then correct count, then fastest answer.
    const finalRound = Math.max(...players.map((p) => p.eliminated_round ?? 0));
    winner = rankPlayers(players.filter((p) => p.eliminated_round === finalRound), gameType)[0];
  } else {
    // Normal games (and rumble round cap): highest total points wins,
    // tiebreak correct count, then fastest correct answer.
    winner = rankPlayers(gameType === "royal_rumble" ? alive : players, gameType)[0];
  }

  const ranked = [winner, ...rankPlayers(players.filter((p) => p.user_id !== winner.user_id), gameType)];
  const monthKey = monthKeyLagos();
  const weekKey = weekKeyLagos();
  for (let i = 0; i < ranked.length; i++) {
    const p = ranked[i];
    await admin
      .from("room_players")
      .update({ placement: i + 1 })
      .eq("room_id", room.id)
      .eq("user_id", p.user_id);
    if (room.match_id) {
      const base = {
        match_id: room.match_id,
        room_id: room.id,
        user_id: p.user_id,
        display_name: p.display_name,
        points: p.points,
        correct_count: p.correct_count,
        fastest_ms: p.fastest_ms,
        placement: i + 1,
        is_winner: p.user_id === winner.user_id,
        month_key: monthKey,
      };
      const { error } = await admin
        .from("results")
        .upsert({ ...base, game_type: gameType, week_key: weekKey }, { onConflict: "match_id,user_id" });
      if (error && /game_type|week_key/.test(error.message)) {
        // Pre-migration schema: save without the new columns.
        await admin.from("results").upsert(base, { onConflict: "match_id,user_id" });
      }
    }
  }
  await admin
    .from("rooms")
    .update({ phase: "finished", winner_id: winner.user_id, winner_name: winner.display_name })
    .eq("id", room.id);
}

export async function POST(req: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase is not configured yet." }, { status: 503 });
  // Local JWT verification (cached JWKS) instead of an auth-server
  // round-trip on every game action; falls back to getUser if needed.
  const { data: claimsData } = await supabase.auth.getClaims();
  let user: { id: string; email?: string } | null = claimsData?.claims
    ? {
        id: claimsData.claims.sub as string,
        email: claimsData.claims.email as string | undefined,
      }
    : null;
  if (!user?.id) {
    const {
      data: { user: fetched },
    } = await supabase.auth.getUser();
    user = fetched ? { id: fetched.id, email: fetched.email } : null;
  }
  if (!user) return NextResponse.json({ error: "You must be logged in." }, { status: 401 });

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Server is missing SUPABASE_SERVICE_ROLE_KEY. See README setup." },
      { status: 503 },
    );
  }

  const body = await req.json().catch(() => ({}));
  const action = body.action as string;

  try {
    if (action === "create_room") {
      // Only the admin (Biglad) creates game lobbies; everyone else joins.
      if (!isAdminEmail(user.email)) {
        return NextResponse.json(
          { error: "Only the admin can create a game lobby. Join with the code your host shares." },
          { status: 403 },
        );
      }
      const name = await displayName(admin, user.id, user.email?.split("@")[0] ?? "Player");
      // Stamp the admin's current game onto the room; later setting changes
      // never affect rooms already created.
      const settings = await getGameSettings(admin);
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = makeCode();
        let { data: room, error } = await admin
          .from("rooms")
          .insert({ code, host_id: user.id, game_type: settings.currentGame })
          .select("*")
          .single();
        if (error && /game_type/.test(error.message)) {
          // Pre-migration schema has no game_type column yet.
          ({ data: room, error } = await admin
            .from("rooms")
            .insert({ code, host_id: user.id })
            .select("*")
            .single());
        }
        if (error || !room) continue; // code collision, retry
        await admin.from("room_players").insert({
          room_id: room.id,
          user_id: user.id,
          display_name: name,
          is_host: true,
        });
        return NextResponse.json({ code: room.code });
      }
      return NextResponse.json({ error: "Could not create a room, try again." }, { status: 500 });
    }

    if (action === "join_room") {
      const code = String(body.code ?? "").trim().toUpperCase();
      const { data: room } = await admin.from("rooms").select("*").eq("code", code).single();
      if (!room) return NextResponse.json({ error: "Room not found. Check the code." }, { status: 404 });
      const players = await getPlayers(admin, room.id);
      if (players.some((p) => p.user_id === user.id)) return NextResponse.json({ code });
      if (room.phase !== "lobby") {
        return NextResponse.json({ error: "That match has already started." }, { status: 409 });
      }
      const name = await displayName(admin, user.id, user.email?.split("@")[0] ?? "Player");
      const { error } = await admin.from("room_players").insert({
        room_id: room.id,
        user_id: user.id,
        display_name: name,
        is_host: false,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ code });
    }

    // All remaining actions need a room the caller belongs to.
    const roomId = String(body.roomId ?? "");
    const [room, players] = await Promise.all([
      getRoom(admin, roomId),
      getPlayers(admin, roomId),
    ]);
    if (!room) return NextResponse.json({ error: "Room not found." }, { status: 404 });
    const me = players.find((p) => p.user_id === user.id);
    if (!me) return NextResponse.json({ error: "You are not in this room." }, { status: 403 });
    const isHost = room.host_id === user.id;
    const hostOnly = () =>
      NextResponse.json({ error: "Only the host can do that." }, { status: 403 });

    switch (action) {
      case "start_match": {
        if (!isHost) return hostOnly();
        if (room.phase !== "lobby" && room.phase !== "finished") {
          return NextResponse.json({ error: "Match already in progress." }, { status: 409 });
        }
        if (players.length < 2) {
          return NextResponse.json({ error: "You need at least 2 players to start." }, { status: 409 });
        }
        const matchId = crypto.randomUUID();
        await admin
          .from("room_players")
          .update({
            alive: true,
            points: 0,
            correct_count: 0,
            fastest_ms: null,
            eliminated_round: null,
            placement: null,
          })
          .eq("room_id", room.id);
        await admin
          .from("rooms")
          .update({ match_id: matchId, winner_id: null, winner_name: null, current_round: 0 })
          .eq("id", room.id);
        await createRound(admin, { ...room, match_id: matchId }, 1);
        return NextResponse.json({ ok: true });
      }

      case "submit_answer": {
        if (room.phase !== "round_active") {
          return NextResponse.json({ error: "No round is active." }, { status: 409 });
        }
        if (!me.alive && roomGameType(room) === "royal_rumble") {
          return NextResponse.json({ error: "You are eliminated." }, { status: 403 });
        }
        const { data: round } = await admin
          .from("rounds")
          .select("*")
          .eq("room_id", room.id)
          .eq("match_id", room.match_id)
          .eq("round_number", room.current_round)
          .single();
        if (!round || round.status !== "active") {
          return NextResponse.json({ error: "Round already closed." }, { status: 409 });
        }
        const now = Date.now();
        const endsAt = new Date(round.ends_at).getTime();
        if (now > endsAt + 5000) {
          await finalizeRound(admin, room);
          return NextResponse.json({ error: "Time is up." }, { status: 409 });
        }
        const choice = String(body.choice ?? "");
        if (!(round.options as string[]).includes(choice)) {
          return NextResponse.json({ error: "Invalid choice." }, { status: 400 });
        }
        const responseMs = Math.min(round.duration_ms, Math.max(0, now - new Date(round.started_at).getTime()));
        const isCorrect = choice === round.answer_name;
        const { error } = await admin.from("answers").insert({
          round_id: round.id,
          room_id: room.id,
          user_id: user.id,
          choice,
          is_correct: isCorrect,
          points: isCorrect ? pointsForCorrect(responseMs, round.duration_ms) : 0,
          response_ms: responseMs,
        });
        if (error) {
          return NextResponse.json({ error: "You already answered this round." }, { status: 409 });
        }
        // Reveal early once everyone still playing has answered
        // (normal games: all players; rumble: alive players only).
        const { data: answers } = await admin
          .from("answers")
          .select("user_id")
          .eq("round_id", round.id);
        const expected =
          roomGameType(room) === "royal_rumble"
            ? players.filter((p) => p.alive).length
            : players.length;
        if ((answers?.length ?? 0) >= expected) await finalizeRound(admin, room);
        return NextResponse.json({ ok: true });
      }

      case "finalize_round": {
        // Any player may trigger reveal after the timer expires (host may
        // force it early). Server checks the clock, so this can't be abused
        // to cut a round short.
        if (room.phase !== "round_active") return NextResponse.json({ ok: true });
        const { data: round } = await admin
          .from("rounds")
          .select("ends_at")
          .eq("room_id", room.id)
          .eq("match_id", room.match_id)
          .eq("round_number", room.current_round)
          .single();
        if (!round) return NextResponse.json({ ok: true });
        // 4s grace after the clock so answers tapped in time on slow
        // connections still land before reveal (host included).
        if (Date.now() < new Date(round.ends_at).getTime() + 4000) {
          return NextResponse.json({ error: "Round is still running." }, { status: 409 });
        }
        await finalizeRound(admin, room);
        return NextResponse.json({ ok: true });
      }

      case "advance_round": {
        // Host can advance anytime; any player can auto-advance once the
        // reveal has had time to show, so rounds continue hands-free even
        // if the host's phone is locked. The client waits ~7s after first
        // seeing the reveal before calling this.
        if (!isHost) {
          const { data: revRound } = await admin
            .from("rounds")
            .select("ends_at, status")
            .eq("room_id", room.id)
            .eq("match_id", room.match_id)
            .eq("round_number", room.current_round)
            .single();
          const revealShownLongEnough =
            revRound?.status === "revealed" &&
            Date.now() > new Date(revRound.ends_at).getTime() + 9000;
          if (!revealShownLongEnough) return hostOnly();
        }
        if (room.phase !== "round_reveal") {
          return NextResponse.json({ error: "Nothing to advance yet." }, { status: 409 });
        }
        const gameType = roomGameType(room);
        const alive = players.filter((p) => p.alive);
        const settings = await getGameSettings(admin);
        const matchOver =
          gameType === "royal_rumble"
            ? alive.length <= 1 || room.current_round >= MAX_ROUNDS
            : room.current_round >= Math.min(settings.roundsPerMatch, MAX_ROUNDS);
        if (matchOver) {
          await finishMatch(admin, room);
        } else {
          await createRound(admin, room, room.current_round + 1);
        }
        return NextResponse.json({ ok: true });
      }

      case "end_match": {
        if (!isHost) return hostOnly();
        if (room.phase === "lobby" || room.phase === "finished") {
          await admin.from("rooms").update({ phase: "finished" }).eq("id", room.id);
        } else {
          if (room.phase === "round_active") await finalizeRound(admin, room);
          const fresh = await getRoom(admin, room.id);
          if (fresh) await finishMatch(admin, fresh);
        }
        return NextResponse.json({ ok: true });
      }

      case "kick_player": {
        if (!isHost) return hostOnly();
        const targetId = String(body.userId ?? "");
        if (targetId === user.id) {
          return NextResponse.json({ error: "You cannot kick yourself." }, { status: 400 });
        }
        await admin
          .from("room_players")
          .delete()
          .eq("room_id", room.id)
          .eq("user_id", targetId);
        return NextResponse.json({ ok: true });
      }

      case "leave_room": {
        if (isHost) {
          return NextResponse.json(
            { error: "Host cannot leave; end the match instead." },
            { status: 400 },
          );
        }
        await admin
          .from("room_players")
          .delete()
          .eq("room_id", room.id)
          .eq("user_id", user.id);
        return NextResponse.json({ ok: true });
      }

      case "reset_lobby": {
        if (!isHost) return hostOnly();
        await admin
          .from("room_players")
          .update({
            alive: true,
            points: 0,
            correct_count: 0,
            fastest_ms: null,
            eliminated_round: null,
            placement: null,
          })
          .eq("room_id", room.id);
        // Returning to the lobby starts fresh, so pick up the admin's
        // current game for the next match in this room.
        const settings = await getGameSettings(admin);
        const { error } = await admin
          .from("rooms")
          .update({
            phase: "lobby",
            current_round: 0,
            winner_id: null,
            winner_name: null,
            game_type: settings.currentGame,
          })
          .eq("id", room.id);
        if (error && /game_type/.test(error.message)) {
          await admin
            .from("rooms")
            .update({ phase: "lobby", current_round: 0, winner_id: null, winner_name: null })
            .eq("id", room.id);
        }
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Something went wrong." },
      { status: 500 },
    );
  }
}
