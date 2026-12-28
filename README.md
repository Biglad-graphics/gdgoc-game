# Logo Clash — GDG on Campus FUNAAB Weekly Game

A deployable multiplayer logo-guessing game. Individual players (no teams),
accounts, rooms with join codes, elimination rounds, and a monthly leaderboard
with a crowned monthly winner.

**Stack:** Next.js (App Router, TypeScript) + Supabase (Auth, Postgres,
Realtime) + Vercel.

## Game rules (exact)

1. Players **sign up / log in** (email + password). A profile with their display
   name is created on signup; results are saved to that account.
2. A host creates a room and shares the **6-character join code** (or join link).
   Other logged-in players join the lobby. Minimum **2 players** to start.
3. Each round, **one blurred logo is shown to all alive players simultaneously**.
   It sharpens as the timer runs; a text hint appears halfway through.
4. Everyone answers at the same time by **choosing from 4 options**.
   - Correct = **500 points + up to 500 speed bonus** (faster = more).
   - **Wrong choice or no answer before the timer ends = eliminated.**
   - Correct players survive to the next round with their points.
5. Timer: 20s in early rounds, tightening by 2s every two rounds (floor 12s),
   and **10s sudden death when 4 or fewer players remain**. Maximum **15 rounds**.
   The round reveals early once every alive player has answered.
6. **Reveal screen** after each round: the correct logo, who picked what,
   who survived/was eliminated, points earned, and live standings.
7. **Last player standing wins.** Edge cases:
   - If *all* remaining players are eliminated in the same round, the winner is
     the best of that round's eliminated players by total points, then correct
     answers, then fastest correct answer.
   - If several players survive to the 15-round cap, highest points wins
     (same tiebreakers).
8. Host controls: start match, reveal early, advance round, end match,
   remove players (in lobby), play again / reset lobby.
9. Every finished match saves a result per player (points, correct count,
   fastest correct time, placement, winner flag). Points accumulate on the
   **monthly leaderboard**; the top player of each completed month is crowned
   **monthly winner**. Months are computed in **Africa/Lagos** time
   (`month_key = YYYY-MM`), so the race flips at midnight Lagos time.

Logo bank: 112 well-known tech/brand logos (name, aliases, hint, category,
difficulty) served from the Simple Icons CDN (`cdn.simpleicons.org/<slug>`).

## How realtime sync works

- Clients subscribe to Supabase Realtime `postgres_changes` on `rooms`,
  `room_players`, `rounds`, and `answers` (filtered to their room) and refetch
  state on any change. A 3-second poll runs as a fallback if realtime is not
  enabled yet.
- **All writes are server-authoritative:** the browser calls `POST /api/game`
  with an action (`create_room`, `join_room`, `start_match`, `submit_answer`,
  `finalize_round`, `advance_round`, `end_match`, `kick_player`, `leave_room`,
  `reset_lobby`). The route handler verifies the caller's Supabase session and
  role (host / alive player), validates timing against the server clock, then
  applies the transition with the service-role client. Clients have read-only
  RLS access to game tables.
- Round reveal is claimed with a conditional update (`status = 'active'`), so
  concurrent finalize calls (timer expiry on many phones) cannot double-award
  points or double-eliminate.

## Database schema

Migration: `supabase/migrations/20260101000000_init.sql`

| Table | Purpose |
|---|---|
| `profiles` | Display name per auth user (auto-created by trigger on signup) |
| `rooms` | Join code, host, phase (`lobby/round_active/round_reveal/finished`), current round, match id, winner |
| `room_players` | Per-room player state: alive, points, correct count, fastest answer, elimination round, placement |
| `rounds` | One logo per round: slug, server-only `answer_name`, `correct_answer` (set at reveal), hint, 4 options, server start/end times |
| `answers` | One choice per player per round, correctness, points, response time |
| `results` | One row per player per finished match, with Lagos `month_key`; feeds the leaderboard |

RLS is enabled on every table: authenticated users can read game state;
profiles are writable only by their owner; answers are visible to their owner
immediately and to everyone else only after reveal. The `rounds.answer_name`
column grant is revoked from client roles. Realtime publication includes all
four live tables.

## Setup — Supabase (one time, ~5 minutes)

1. Create a free project at <https://supabase.com> (any region; EU West is
   usually closest to Nigeria).
2. Open **SQL Editor**, paste the contents of
   `supabase/migrations/20260101000000_init.sql`, and run it. This creates the
   tables, RLS policies, signup trigger, and realtime publication.
3. **Authentication → Providers → Email**: make sure Email is enabled.
   - For a smoother game night you may turn **off** "Confirm email" so players
     can sign up and play immediately. Leave it on if you prefer verified emails
     (players then confirm via email before first login).
4. **Project Settings → API**: copy the Project URL, the `anon` public key,
   and the `service_role` key.

## Setup — local development

```bash
cp .env.example .env.local
# fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
# and SUPABASE_SERVICE_ROLE_KEY
npm install
npm run dev
```

Open <http://localhost:3000>, sign up, create a room, and join from a second
browser/incognito window with a second account to test multiplayer.

Without env vars the app still builds and runs, showing a setup notice instead
of crashing (`npm run build` passes with no `.env.local`).

## Deploy — Vercel

1. Push this folder to a GitHub repo.
2. At <https://vercel.com>, **Add New → Project**, import the repo. Framework
   preset: Next.js (auto-detected). No build settings to change.
3. In **Environment Variables**, add all three:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; never prefix it with `NEXT_PUBLIC_`)
4. Deploy. You get a public URL like `https://gdgoc-logo-game.vercel.app`.
5. In Supabase **Authentication → URL Configuration**, set the Site URL to your
   Vercel URL (and add it to Redirect URLs) so auth emails link back correctly.
6. Share the URL with the chapter. Host creates a room, shares the code/link,
   everyone signs up once and plays.

## Anti-cheat notes & limitations

- Answer timing, correctness, points, and eliminations are decided on the
  server; a player cannot submit twice, answer after elimination, or reveal a
  round early (only the host can force reveal). Other players' choices are
  hidden by RLS until reveal, and `answer_name` is not readable by clients.
- **Known limitation:** the logo image comes from `cdn.simpleicons.org/<slug>`,
  so the slug (which hints at the brand) is visible in the browser network tab
  / image URL to a determined player, and the blur is CSS. For a friendly
  chapter game this is acceptable; hardening would mean proxying/obfuscating
  images server-side.
- The host is trusted (can force reveal/end). Pick a host who is not playing
  to win, or rotate hosts weekly.
- Free tiers: Supabase and Vercel free plans are plenty for a campus chapter.
  Note Supabase free projects pause after long inactivity — open the dashboard
  before game night if it has been idle for weeks.
