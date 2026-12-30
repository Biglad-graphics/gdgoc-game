"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function AuthForm({ mode }: { mode: "login" | "signup" | "forgot" | "reset" }) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const supabase = createClient();
    if (!supabase) {
      setError("Supabase is not configured yet. See the README setup steps.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setInfo("Reset link sent. Check your email (and spam folder), then tap the link to set a new password.");
        return;
      }
      if (mode === "reset") {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          setError("This reset link has expired or was already used. Request a new one from the forgot-password page.");
          return;
        }
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setInfo("Password updated. Taking you to the game…");
        window.location.assign("/dashboard");
        return;
      }
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName.trim() || email.split("@")[0] } },
        });
        if (error) throw error;
        if (!data.session) {
          setInfo("Account created. Check your email to confirm, then log in.");
          return;
        }
        // Ensure a profile row exists (also created by a DB trigger on signup).
        // Fire-and-forget: don't block entering the game on this write.
        if (data.user) {
          void supabase.from("profiles").upsert(
            {
              id: data.user.id,
              display_name: displayName.trim() || email.split("@")[0],
            },
            { onConflict: "id", ignoreDuplicates: true },
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      // Full navigation so the freshly set auth cookies are sent with the
      // dashboard request (client-side routing can race cookie writes and
      // bounce back to /login).
      window.location.assign("/dashboard");
      return;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" style={{ maxWidth: 480, margin: "18px auto" }}>
      <span className={`pill ${mode === "signup" ? "green" : mode === "login" ? "blue" : "yellow"}`}>
        {mode === "signup" ? "Join the game" : mode === "login" ? "Welcome back" : "Password help"}
      </span>
      <h2 style={{ marginTop: 12 }}>
        {mode === "signup"
          ? "Create your account"
          : mode === "login"
            ? "Log in"
            : mode === "forgot"
              ? "Forgot your password?"
              : "Set a new password"}
      </h2>
      {mode === "forgot" && (
        <p className="muted">Enter your account email and we will send you a reset link.</p>
      )}
      <form onSubmit={onSubmit}>
        {mode === "signup" && (
          <>
            <label htmlFor="name">Display name (shown on leaderboard)</label>
            <input
              id="name"
              type="text"
              required
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Biglad"
            />
          </>
        )}
        {mode !== "reset" && (<>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />
        </>)}
        {mode !== "forgot" && (<>
        <label htmlFor="password">{mode === "reset" ? "New password" : "Password"}</label>
        <input
          id="password"
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 6 characters"
        />
        </>)}
        {error && <div className="error">{error}</div>}
        {info && <div className="notice">{info}</div>}
        <button className="btn blue" type="submit" disabled={busy} style={{ width: "100%" }}>
          {busy
            ? "Please wait…"
            : mode === "signup"
              ? "Sign up & play"
              : mode === "login"
                ? "Log in & play"
                : mode === "forgot"
                  ? "Send reset link"
                  : "Save new password"}
        </button>
      </form>
      <p className="muted" style={{ marginTop: 16 }}>
        {mode === "signup" ? (
          <>Already have an account? <Link href="/login">Log in</Link></>
        ) : mode === "login" ? (
          <>
            New here? <Link href="/signup">Create an account</Link>
            {" · "}
            <Link href="/forgot-password">Forgot password?</Link>
          </>
        ) : (
          <>Remembered it? <Link href="/login">Log in</Link></>
        )}
      </p>
    </section>
  );
}
