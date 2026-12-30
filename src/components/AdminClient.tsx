"use client";

import { useEffect, useState } from "react";
import { GAME_INFO, GAME_TYPES, type GameSettings, type GameType } from "@/lib/game";

type Stats = {
  monthKey: string;
  totalPlayers: number;
  resultsThisMonth: number;
  playersThisMonth: number;
  matchesThisMonth: number;
};

export default function AdminClient() {
  const [settings, setSettings] = useState<GameSettings | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [game, setGame] = useState<GameType>("logo_clash");
  const [rounds, setRounds] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [clearArmed, setClearArmed] = useState<"month" | "all" | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    fetch("/api/admin")
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Could not load admin settings.");
        setSettings(data.settings);
        setStats(data.stats);
        setGame(data.settings.currentGame);
        setRounds(data.settings.roundsPerMatch);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load admin settings."));
  }, []);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentGame: game, roundsPerMatch: rounds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save settings.");
      setSettings(data.settings);
      setSaved(
        `Saved. New rooms will play ${GAME_INFO[game].name} (${rounds} rounds). Rooms already created keep their game.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }

  async function clearLeaderboard(scope: "month" | "all") {
    if (clearArmed !== scope) {
      setClearArmed(scope);
      return;
    }
    setClearing(true);
    setError(null);
    setSaved(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_leaderboard", scope, confirm: "CLEAR" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not clear leaderboard.");
      setSaved(
        scope === "all"
          ? `Leaderboard cleared. Deleted ${data.deleted} result(s) across all months.`
          : `Leaderboard cleared for ${data.monthKey}. Deleted ${data.deleted} result(s).`,
      );
      setStats((prev) =>
        prev ? { ...prev, resultsThisMonth: 0, playersThisMonth: 0, matchesThisMonth: 0 } : prev,
      );
      setClearArmed(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not clear leaderboard.");
    } finally {
      setClearing(false);
    }
  }

  if (!settings && !error) {
    return (
      <section className="card">
        <p className="muted">Loading admin settings…</p>
      </section>
    );
  }

  return (
    <>
      <section className="card">
        <span className="pill red">Admin</span>
        <h2 style={{ marginTop: 10 }}>Game of the week</h2>
        <p className="muted">
          Pick the game new rooms will play. Changing this never breaks a room or match
          already in progress — each room keeps the game it was created with.
        </p>
        {settings?.migrationNeeded && (
          <div className="error">
            The weekly-games database migration has not run yet, so the site is on defaults
            (Logo Clash, 10 rounds). Run{" "}
            <span className="mono">supabase/migrations/20261229000000_weekly_games_admin.sql</span>{" "}
            in the Supabase SQL Editor, then save here.
          </div>
        )}
        {error && <div className="error">{error}</div>}
        {saved && <div className="notice">{saved}</div>}

        <div className="admin-games">
          {GAME_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              className={`admin-game ${game === type ? "selected" : ""}`}
              onClick={() => setGame(type)}
              aria-pressed={game === type}
            >
              <strong>{GAME_INFO[type].name}</strong>
              <span className="muted">{GAME_INFO[type].tagline}</span>
              <span className={`pill ${GAME_INFO[type].elimination ? "red" : "green"}`}>
                {GAME_INFO[type].elimination ? "Elimination" : "No elimination"}
              </span>
              {settings?.currentGame === type && <span className="pill dark">Current</span>}
            </button>
          ))}
        </div>
        <p className="muted">{GAME_INFO[game].howTo}</p>

        <label htmlFor="rounds">Rounds per match (normal games)</label>
        <div className="row" id="rounds" style={{ margin: "6px 0 16px" }}>
          {[5, 10, 15].map((n) => (
            <button
              key={n}
              type="button"
              className={`btn small ${rounds === n ? "dark" : ""}`}
              onClick={() => setRounds(n)}
              aria-pressed={rounds === n}
            >
              {n} rounds
            </button>
          ))}
        </div>
        <p className="muted">
          Royal Rumble ignores this and runs until one player is left (15-round cap).
        </p>
        <button className="btn green" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        {settings?.updatedAt && (
          <p className="muted" style={{ marginTop: 12 }}>
            Last updated {new Date(settings.updatedAt).toLocaleString("en-GB")}
            {settings.updatedBy ? ` by ${settings.updatedBy}` : ""}.
          </p>
        )}
      </section>

      {stats && (
        <section className="card">
          <h2>Chapter stats</h2>
          <div className="row">
            <span className="pill blue">{stats.totalPlayers} registered players</span>
            <span className="pill green">{stats.matchesThisMonth} matches this month</span>
            <span className="pill yellow">{stats.playersThisMonth} players this month</span>
            <span className="pill dark">{stats.resultsThisMonth} results saved</span>
          </div>
          <p className="muted">
            Month: <span className="mono">{stats.monthKey}</span> (Africa/Lagos). The leaderboard
            resets itself when the month flips; past months stay viewable.
          </p>
        </section>
      )}

      <section className="card">
        <span className="pill red">Danger zone</span>
        <h2 style={{ marginTop: 10 }}>Clear leaderboard data</h2>
        <p className="muted">
          Deletes saved match results (for example test matches). Player accounts and rooms
          are not touched. This cannot be undone — tap a button twice to confirm.
        </p>
        <div className="row">
          <button
            className="btn red"
            disabled={clearing}
            onClick={() => clearLeaderboard("month")}
          >
            {clearing
              ? "Clearing…"
              : clearArmed === "month"
                ? "Tap again to clear this month"
                : "Clear this month"}
          </button>
          <button
            className="btn red"
            disabled={clearing}
            onClick={() => clearLeaderboard("all")}
          >
            {clearing
              ? "Clearing…"
              : clearArmed === "all"
                ? "Tap again to clear ALL months"
                : "Clear all months"}
          </button>
          {clearArmed && !clearing && (
            <button className="btn" onClick={() => setClearArmed(null)}>
              Cancel
            </button>
          )}
        </div>
      </section>
    </>
  );
}
