"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { logoUrl, preloadLogos } from "@/lib/logos";
import {
  GAME_INFO,
  isGameType,
  type Answer,
  type GameType,
  type Room,
  type RoomPlayer,
  type Round,
} from "@/lib/game";

const ROUND_COLUMNS =
  "id, room_id, match_id, round_number, game_type, prompt, image_slugs, logo_slug, correct_answer, hint, category, options, started_at, ends_at, duration_ms, status";
const ROUND_COLUMNS_LEGACY =
  "id, room_id, match_id, round_number, logo_slug, correct_answer, hint, category, options, started_at, ends_at, duration_ms, status";

async function gameAction(body: Record<string, unknown>) {
  const res = await fetch("/api/game", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export default function RoomClient({ code }: { code: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [round, setRound] = useState<Round | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  const [roundsPerMatch, setRoundsPerMatch] = useState(10);
  const finalizeSentFor = useRef<string | null>(null);
  const loadSeq = useRef(0);
  const loadInFlight = useRef(false);
  const loadQueued = useRef(false);
  const settingsLoaded = useRef(false);
  const userIdRef = useRef<string | null>(null);
  const [pendingChoice, setPendingChoice] = useState<string | null>(null);

  const doLoad = useCallback(async () => {
    const seq = ++loadSeq.current;
    const supabase = createClient();
    if (!supabase) return;
    const { data: roomData } = await supabase
      .from("rooms")
      .select("*")
      .eq("code", code)
      .single();
    if (seq !== loadSeq.current) return; // a newer load superseded this one
    if (!roomData) {
      setError("Room not found. Check the code with your host.");
      return;
    }
    setRoom(roomData as Room);
    const playersPromise = supabase
      .from("room_players")
      .select("*")
      .eq("room_id", roomData.id)
      .order("joined_at", { ascending: true });

    // Rounds-per-match (for the final-round button label). Falls back to 10
    // if game_settings does not exist yet (migration not run).
    if (!settingsLoaded.current) {
      settingsLoaded.current = true;
      supabase
      .from("game_settings")
      .select("rounds_per_match")
      .eq("id", 1)
      .single()
      .then(({ data }) => {
        if (data?.rounds_per_match) setRoundsPerMatch(data.rounds_per_match);
      });
    }

    if (roomData.match_id && roomData.current_round > 0) {
      const roundQuery = (columns: string) =>
        supabase
          .from("rounds")
          .select(columns)
          .eq("room_id", roomData.id)
          .eq("match_id", roomData.match_id)
          .eq("round_number", roomData.current_round)
          .single();
      const [{ data: playerData }, roundResult] = await Promise.all([
        playersPromise,
        roundQuery(ROUND_COLUMNS),
      ]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let roundData: any = roundResult.data;
      if (roundResult.error) {
        // Pre-migration schema: retry without the new columns.
        roundData = (await roundQuery(ROUND_COLUMNS_LEGACY)).data as typeof roundData;
      }
      if (seq !== loadSeq.current) return;
      setPlayers((playerData as RoomPlayer[]) ?? []);
      setRound((roundData as Round) ?? null);
      if (roundData) {
        // Full answer list only matters at reveal. During the round, fetch
        // just my own answer (keeps the locked-in state after a reload)
        // instead of every player's row on every sync.
        let query = supabase.from("answers").select("*").eq("round_id", roundData.id);
        if (roomData.phase === "round_active" && userIdRef.current) {
          query = query.eq("user_id", userIdRef.current);
        }
        const { data: answerData } = await query;
        if (seq !== loadSeq.current) return;
        setAnswers((answerData as Answer[]) ?? []);
      } else {
        setAnswers([]);
      }
    } else {
      const { data: playerData } = await playersPromise;
      setPlayers((playerData as RoomPlayer[]) ?? []);
      setRound(null);
      setAnswers([]);
    }
  }, [code]);

  // Coalesce sync storms: if a load is already running, queue at most one
  // rerun instead of stacking dozens of identical query batches when many
  // players answer at once.
  const load = useCallback(async () => {
    if (loadInFlight.current) {
      loadQueued.current = true;
      return;
    }
    loadInFlight.current = true;
    try {
      await doLoad();
    } finally {
      loadInFlight.current = false;
      if (loadQueued.current) {
        loadQueued.current = false;
        void load();
      }
    }
  }, [doLoad]);

  // Debounced load for realtime events (answers arriving in a burst).
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleLoad = useCallback(() => {
    if (debounceTimer.current) return;
    debounceTimer.current = setTimeout(() => {
      debounceTimer.current = null;
      void load();
    }, 400);
  }, [load]);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      userIdRef.current = data.user?.id ?? null;
      setUserId(userIdRef.current);
    });
    preloadLogos();
    load();

    // Live sync via Supabase Realtime (postgres_changes). A slow poll runs as
    // a fallback in case realtime is not enabled on the project yet.
    let channel: ReturnType<typeof supabase.channel> | null = null;
    supabase
      .from("rooms")
      .select("id")
      .eq("code", code)
      .single()
      .then(({ data }) => {
        if (!data) return;
        channel = supabase
          .channel(`room-${data.id}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${data.id}` }, scheduleLoad)
          .on("postgres_changes", { event: "*", schema: "public", table: "room_players", filter: `room_id=eq.${data.id}` }, scheduleLoad)
          .on("postgres_changes", { event: "*", schema: "public", table: "rounds", filter: `room_id=eq.${data.id}` }, scheduleLoad)
          .on("postgres_changes", { event: "*", schema: "public", table: "answers", filter: `room_id=eq.${data.id}` }, scheduleLoad)
          .subscribe();
      });
    const poll = setInterval(load, 15000);
    return () => {
      clearInterval(poll);
      if (channel) supabase.removeChannel(channel);
    };
  }, [code, load, scheduleLoad]);

  // Clear stale error banners when the game moves to a new phase/round.
  const phaseKey = room ? `${room.phase}-${room.current_round}` : "";
  useEffect(() => {
    setError(null);
  }, [phaseKey]);

  // Timer tick + auto-reveal when time expires (server verifies the clock).
  useEffect(() => {
    if (!room || room.phase !== "round_active" || !round) return;
    const tick = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(tick);
  }, [room, round]);

  useEffect(() => {
    if (!room || room.phase !== "round_active" || !round) return;
    if (now >= new Date(round.ends_at).getTime() + 4500 && finalizeSentFor.current !== round.id) {
      finalizeSentFor.current = round.id;
      gameAction({ action: "finalize_round", roomId: room.id }).then(load).catch(() => {});
    }
  }, [now, room, round, load]);

  // Rounds continue hands-free: 7s after the reveal appears, advance
  // automatically (host or any player; server verifies reveal timing).
  const autoAdvancedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!room || room.phase !== "round_reveal" || !round) return;
    const key = `${room.id}-${round.round_number}`;
    if (autoAdvancedFor.current === key) return;
    let tries = 0;
    const attempt = () => {
      tries++;
      gameAction({ action: "advance_round", roomId: room.id })
        .then(() => {
          autoAdvancedFor.current = key;
          load();
        })
        .catch(() => {
          // Server may still be in the reveal grace window; retry.
          if (tries < 6) timer = setTimeout(attempt, 5000);
        });
    };
    let timer = setTimeout(attempt, 7000);
    return () => clearTimeout(timer);
  }, [room, round, load]);

  async function act(body: Record<string, unknown>) {
    if (!room) return;
    setBusy(true);
    setError(null);
    try {
      await gameAction({ ...body, roomId: room.id });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!room) {
    return (
      <section className="card">
        <h2>Room {code}</h2>
        {error ? <div className="error">{error}</div> : <p className="muted">Loading room…</p>}
        <Link className="btn" href="/dashboard">Back to dashboard</Link>
      </section>
    );
  }

  const me = players.find((p) => p.user_id === userId);
  const isHost = room.host_id === userId;
  const alive = players.filter((p) => p.alive);
  const myAnswer = answers.find((a) => a.user_id === userId && a.round_id === round?.id);
  const gameType: GameType = isGameType(room.game_type)
    ? room.game_type
    : isGameType(round?.game_type)
      ? round.game_type
      : "logo_clash";
  const game = GAME_INFO[gameType];
  const standings = [...players].sort((a, b) =>
    game.elimination
      ? Number(b.alive) - Number(a.alive) || b.points - a.points
      : b.points - a.points || b.correct_count - a.correct_count,
  );
  const isFinalRound =
    gameType === "royal_rumble"
      ? alive.length <= 1
      : Boolean(round && round.round_number >= roundsPerMatch);

  const notStarted = Boolean(
    round && room.phase === "round_active" && now < new Date(round.started_at).getTime(),
  );
  const elapsed = round ? now - new Date(round.started_at).getTime() : 0;
  const progress = round ? Math.min(1, Math.max(0, elapsed / round.duration_ms)) : 0;
  const secondsLeft = round
    ? Math.max(0, Math.ceil((new Date(round.ends_at).getTime() - now) / 1000))
    : 0;
  const blurPx = room.phase === "round_active" ? Math.round(18 * (1 - progress)) : 0;
  const showHint = progress >= 0.5 || room.phase === "round_reveal";

  return (
    <>
      {error && <div className="error">{error}</div>}

      {room.phase === "lobby" && (
        <section className="card" style={{ textAlign: "center" }}>
          <span className="pill blue">Lobby — share this code</span>
          <div className="code-big mono">{room.code}</div>
          <div className="row center">
            <button
              className="btn small"
              onClick={async () => {
                await navigator.clipboard.writeText(
                  `${window.location.origin}/room/${room.code}`,
                ).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? "Link copied ✓" : "Copy join link"}
            </button>
          </div>
          <p>
            <span className={`pill ${game.elimination ? "red" : "blue"}`}>{game.name}</span>
          </p>
          <p className="muted">
            {players.length} player{players.length === 1 ? "" : "s"} in. Minimum 2 to start.{" "}
            {game.howTo}
            {gameType !== "royal_rumble" && ` ${roundsPerMatch} rounds, highest total wins.`}
          </p>
          {!me ? (
            <button
              className="btn blue"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await gameAction({ action: "join_room", code: room.code });
                  await load();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Could not join.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Join this room
            </button>
          ) : isHost ? (
            <button className="btn green" disabled={busy || players.length < 2} onClick={() => act({ action: "start_match" })}>
              Start match
            </button>
          ) : (
            <p className="muted">Waiting for the host to start…</p>
          )}
        </section>
      )}

      {(room.phase === "round_active" || room.phase === "round_reveal") && round && (
        <section className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="pill red">
              {game.name} · Round {round.round_number}
              {gameType !== "royal_rumble" ? `/${roundsPerMatch}` : ""}
            </span>
            <span className="pill dark">
              {game.elimination ? `${alive.length} alive` : `${players.length} players`}
            </span>
            <span className="mono" style={{ fontWeight: 900, fontSize: 22 }}>
              {room.phase === "round_active"
                ? notStarted
                  ? "Get ready…"
                  : `${secondsLeft}s`
                : "Reveal"}
            </span>
          </div>

          <div
            className={`logo-stage ${gameType === "royal_rumble" ? "rumble" : ""}`}
            style={{ marginTop: 14 }}
          >
            {round.image_slugs && round.image_slugs.length > 0 ? (
              <>
                {round.prompt && <div className="prompt-big">{round.prompt}</div>}
                <div className="clue-images">
                  {round.image_slugs.map((slug) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={slug} src={logoUrl(slug)} alt="Clue logo" />
                  ))}
                </div>
              </>
            ) : round.logo_slug ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl(round.logo_slug)}
                alt="Blurred logo to guess"
                style={{ filter: `blur(${blurPx}px)` }}
              />
            ) : (
              <div className="prompt-big">{round.prompt}</div>
            )}
            <div className="timerbar">
              <div style={{ width: `${(1 - progress) * 100}%` }} />
            </div>
            <div>
              <span className="pill yellow">{round.category}</span>{" "}
              {showHint && <span>Hint: {round.hint}</span>}
            </div>
          </div>

          {room.phase === "round_reveal" && round.correct_answer && (
            <div className="notice" style={{ textAlign: "center" }}>
              Answer: <strong>{round.correct_answer}</strong>
              {myAnswer
                ? myAnswer.is_correct
                  ? ` — you scored +${myAnswer.points} 🎉`
                  : game.elimination
                    ? " — you picked wrong and are eliminated."
                    : " — wrong pick, 0 points this round. You are still in!"
                : game.elimination
                  ? me && !me.alive && me.eliminated_round === round.round_number
                    ? " — no answer, you are eliminated."
                    : ""
                  : " — no answer, 0 points this round. You are still in!"}
            </div>
          )}

          {game.elimination && me && !me.alive && room.phase === "round_active" && (
            <p className="muted" style={{ textAlign: "center" }}>
              You are eliminated — spectating the survivors. Your points still count this month.
            </p>
          )}

          <div className="options">
            {round.options.map((option) => {
              let cls = "btn option";
              if (room.phase === "round_reveal" && option === round.correct_answer) cls += " correct";
              else if (myAnswer?.choice === option && room.phase === "round_reveal") cls += " wrong";
              else if (myAnswer?.choice === option || pendingChoice === option) cls += " picked";
              return (
                <button
                  key={option}
                  className={cls}
                  disabled={
                    busy ||
                    notStarted ||
                    room.phase !== "round_active" ||
                    !me ||
                    (game.elimination && !me.alive) ||
                    Boolean(myAnswer) ||
                    Boolean(pendingChoice)
                  }
                  onClick={() => {
                    setPendingChoice(option);
                    act({ action: "submit_answer", choice: option }).finally(() =>
                      setPendingChoice(null),
                    );
                  }}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {(myAnswer || pendingChoice) && room.phase === "round_active" && (
            <p className="muted" style={{ textAlign: "center" }}>
              {pendingChoice && !myAnswer ? "Locking in your answer…" : "Answer locked in. Waiting for everyone else / the timer…"}
            </p>
          )}

          {room.phase === "round_reveal" && (
            <>
              <h3>Round results</h3>
              <table className="board">
                <thead>
                  <tr><th>Player</th><th>Pick</th><th>Result</th><th>Points</th></tr>
                </thead>
                <tbody>
                  {players
                    .filter(
                      (p) =>
                        !game.elimination ||
                        p.alive ||
                        p.eliminated_round === round.round_number,
                    )
                    .map((p) => {
                      const a = answers.find((x) => x.user_id === p.user_id);
                      const result = a?.is_correct
                        ? game.elimination
                          ? "✅ Survives"
                          : "✅ Correct"
                        : game.elimination
                          ? "❌ Eliminated"
                          : a
                            ? "❌ Wrong · 0 pts"
                            : "— No answer · 0 pts";
                      return (
                        <tr key={p.user_id}>
                          <td>{p.display_name}</td>
                          <td>{a?.choice ?? "— no answer"}</td>
                          <td>{result}</td>
                          <td className="mono">{a?.is_correct ? `+${a.points}` : "0"}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </>
          )}

          {isHost && (
            <div className="row" style={{ marginTop: 16 }}>
              {room.phase === "round_reveal" && (
                <button className="btn green" disabled={busy} onClick={() => act({ action: "advance_round" })}>
                  {isFinalRound ? "Crown the winner 👑" : "Next round →"}
                </button>
              )}
              {room.phase === "round_active" && (
                <button className="btn yellow" disabled={busy} onClick={() => act({ action: "finalize_round" })}>
                  Reveal now (host)
                </button>
              )}
              <button className="btn red" disabled={busy} onClick={() => act({ action: "end_match" })}>
                End match
              </button>
            </div>
          )}
          {!isHost && room.phase === "round_reveal" && (
            <p className="muted">Next round starting automatically…</p>
          )}
        </section>
      )}

      {room.phase === "finished" && (
        <section className="card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 56 }}>👑</div>
          <h2>{room.winner_name ? `${room.winner_name} wins!` : "Match finished"}</h2>
          <p className="muted">Results are saved to this month&apos;s leaderboard.</p>
          <table className="board" style={{ textAlign: "left" }}>
            <thead>
              <tr><th>#</th><th>Player</th><th>Points</th><th>Correct</th><th>Fastest</th></tr>
            </thead>
            <tbody>
              {[...players]
                .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99))
                .map((p) => (
                  <tr key={p.user_id}>
                    <td>{p.placement === 1 ? "👑" : p.placement ?? "—"}</td>
                    <td>{p.display_name}</td>
                    <td className="mono">{p.points}</td>
                    <td className="mono">{p.correct_count}</td>
                    <td className="mono">
                      {p.fastest_ms !== null ? `${(p.fastest_ms / 1000).toFixed(1)}s` : "—"}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <div className="row center" style={{ marginTop: 16 }}>
            {isHost && (
              <>
                <button className="btn green" disabled={busy} onClick={() => act({ action: "start_match" })}>
                  Play again
                </button>
                <button className="btn" disabled={busy} onClick={() => act({ action: "reset_lobby" })}>
                  Back to lobby
                </button>
              </>
            )}
            <Link className="btn yellow" href="/leaderboard">Monthly leaderboard</Link>
          </div>
        </section>
      )}

      <section className="card">
        <h2>Players &amp; standings</h2>
        <div className="players">
          {standings.map((p) => (
            <div key={p.user_id} className={`player ${game.elimination && !p.alive ? "dead" : ""}`}>
              <span className="name">
                {p.display_name}
                {p.user_id === userId ? " (you)" : ""}
              </span>
              <span className="row" style={{ gap: 6 }}>
                {p.is_host && <span className="pill dark">Host</span>}
                {game.elimination && (
                  <span className={`pill ${p.alive ? "green" : "red"}`}>
                    {p.alive ? "Alive" : "Out"}
                  </span>
                )}
              </span>
              <span className="pts mono">
                {p.points} pts · {p.correct_count} correct
              </span>
              {isHost && p.user_id !== userId && room.phase === "lobby" && (
                <button
                  className="btn small red"
                  disabled={busy}
                  onClick={() => act({ action: "kick_player", userId: p.user_id })}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        {!isHost && room.phase === "lobby" && (
          <button className="btn small" disabled={busy} onClick={() => act({ action: "leave_room" })}>
            Leave room
          </button>
        )}
      </section>
    </>
  );
}
