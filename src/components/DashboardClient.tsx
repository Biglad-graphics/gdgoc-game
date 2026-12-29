"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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

export default function DashboardClient({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const data = await gameAction({ action: "create_room" });
      router.push(`/room/${data.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create room.");
      setBusy(false);
    }
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await gameAction({ action: "join_room", code });
      router.push(`/room/${data.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <span className="pill yellow">Player</span>
        <h2 style={{ marginTop: 10 }}>Ready, {displayName}?</h2>
        <p className="muted">
          Host a room and share the code, or join a room your host created. New rooms play
          this week's game. Everyone gets the same question, everyone picks, fastest
          correct answer scores most.
        </p>
        {error && <div className="error">{error}</div>}
        <div className="row">
          <button className="btn green" onClick={create} disabled={busy}>
            Create room (host)
          </button>
        </div>
        <form onSubmit={join} style={{ marginTop: 22 }}>
          <label htmlFor="code">Join with room code</label>
          <input
            id="code"
            type="text"
            required
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g. K7QX2A"
            className="mono"
            style={{ textTransform: "uppercase", letterSpacing: ".2em" }}
          />
          <button className="btn blue" type="submit" disabled={busy}>
            Join room
          </button>
        </form>
      </section>
    </>
  );
}
