# GDGoC Weekly Game — GDG on Campus FUNAAB

A deployable weekly multiplayer game. Individual players (no teams), accounts,
rooms with join codes, a different game each week chosen by the admin, and a
monthly leaderboard with a crowned monthly winner that resets each new month.

**Stack:** Next.js (App Router, TypeScript) + Supabase (Auth, Postgres,
Realtime) + Vercel.

## Games

The admin picks the **game of the week** (see Admin below). New rooms are
stamped with that game at creation; changing the setting never breaks a room
or match already in progress.

| Game | What happens |
|---|---|
| **Logo Clash** (`logo_clash`) | One blurred logo for everybody, sharpening as the timer runs, hint halfway. Pick the brand from 4 options. |
| **Tech Trivia** (`tech_trivia`) | GDG/dev knowledge question for everybody. Pick the answer from 4 options. |
| **3 Images, 1 Tech Word** (`three_images`) | Three clue logos shown together hint at one tech word. Pick the word from 4 options. |
| **Royal Rumble — Techie Rumble** (`royal_rumble`) | Elimination special: fast 10s rounds mixing blurred logos and trivia. Wrong/no answer eliminates you; last player standing wins. |

## Game rules (exact)

1. Players **sign up / log in** (email + password). A profile with their display
   name is created on signup; results are saved to that account.
2. A host creates a room and shares the **6-character join code** (or join link).
   Other logged-in players join the lobby. Minimum **2 players** to start.
   The room plays the admin's current game of the week.
3. Each round, **the same question is shown to all players simultaneously**
   (blurred logo / trivia prompt / 3 clue images / rumble mix). Everyone
   answers at the same time by **choosing from 4 options**. Questions never
   repeat within a match.
4. **Normal games (Logo Clash, Tech Trivia, 3 Images): nobody is
   disqualified.** Correct = **500 points + up to 500 speed bonus** (faster =
   more). **Wrong choice or no answer = 0 points that round** and you keep
   playing. Everyone plays every round; after the final round the **highest
   total wins** (tiebreak: correct count, then fastest correct answer).
5. **Royal Rumble only:** wrong choice or no answer **eliminates** you.
   Last player standing wins. If everyone is eliminated in the same round,
   the winner is the best of that round by points, then correct answers, then
   fastest correct answer. 15-round cap; several survivors at the cap =
   highest points wins.
6. Timer: normal games 20s early, tightening by 2s every two rounds (floor
   12s); Royal Rumble flat 10s. A 3-second "get ready" buffer runs before
   each clock starts. The round reveals early once everyone still playing
   has answered.
7. Rounds per match (normal games) is set by the admin: **5, 10 or 15**
   (default 10). Royal Rumble runs until one player is left (15-round cap).
8. **Reveal screen** after each round: the correct answer, who picked what,
   points earned, and live standings.
9. Host controls: start match, reveal early, advance round, end match,
   remove players (in lobby), play again / reset lobby. Returning to the
   lobby picks up the admin's current game for the next match.
10. Every finished match saves a result per player (points, correct count,
    fastest correct time, placement, winner flag, **game_type**, Lagos
    **week_key** `YYYY-Www`). Points from all weekly games accumulate on the
    **monthly leaderboard** with a per-game points breakdown; the top player
    of each completed month is crowned **monthly winner**. Months are
    computed in **Africa/Lagos** time (`month_key = YYYY-MM`), so a new month
    automatically starts a fresh board (the monthly reset) and past months
    stay viewable.

Content banks: 112 logos (`src/lib/logos.ts`, Simple Icons CDN), 58 tech
trivia questions and 36 three-images puzzles (`src/lib/questions.ts`).

## Admin

- Admin email: **bigladgraphics@gmail.com** (`ADMIN_EMAIL` in
  `src/lib/admin.ts`). Sign in with that account and open **/admin**
  (an Admin link appears in the nav/dashboard only for that email).
- The admin decides the game per week: pick **current game** and **rounds
  per match** (5/10/15), then Save. New rooms use the new setting; rooms
  already created keep their game. The page also shows basic chapter stats
  (registered players, matches/players/results this month).
- Settings live in the single-row `game_settings` table. Writes go through
  `POST /api/admin`, which verifies the session email server-side before
  writing with the service role — non-admins get 403 and the /admin page
  shows a not-authorized message.
- If the weekly-games migration has not run yet, the site falls back to
  Logo Clash / 10 rounds instead of crashing, and /admin tells you to run it.

## How realtime sync works

- Clients subscribe to Supabase Realtime `postgres_changes` on `rooms`,
  `room_players`, `rounds`, and `answers` (filtered to their room) and refetch
  state on any change. A 3-second poll runs as a fallback if realtime is not
  enabled yet.
- **All writes are server-authoritative:** the browser calls `POST /api/game`
  with an action (`create_room`, `join_room`, `start_match`, `submit_answer`,
  `finalize_round`, `advance_round`, `end_match`, `kick_player`, `leave_room`,
  `reset_lobby`). The route handler verifies the caller's Supabase session and
  role (host / player in room), validates timing against the server clock, then
  applies the transition with the service-role client. Clients have read-only
  RLS access to game tables.
- Round reveal is claimed with a conditional update (`status = 'active'`), so
  concurrent finalize calls (timer expiry on many phones) cannot double-award
  points or double-eliminate.

## Database schema

Migrations: `supabase/migrations/20260101000000_init.sql`, then
`supabase/migrations/20261229000000_weekly_games_admin.sql` (weekly games +
admin settings; safe to re-run).

| Table | Purpose |
|---|---|
| `profiles` | Display name per auth user (auto-created by trigger on signup) |
| `rooms` | Join code, host, phase, current round, match id, winner, `game_type` stamped at creation |
| `room_players` | Per-room player state: alive, points, correct count, fastest answer, elimination round, placement |
| `rounds` | One question per round: `game_type`, `prompt`, `image_slugs` (3-images), `logo_slug`, server-only `answer_name`, `correct_answer` (set at reveal), hint, 4 options, server start/end times |
| `answers` | One choice per player per round, correctness, points, response time |
| `results` | One row per player per finished match, with Lagos `month_key`, `game_type`, `week_key`; feeds the leaderboard |
| `game_settings` | Single row (id=1): admin's `current_game`, `rounds_per_match`; authenticated read, server-only write |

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
   tables, RLS policies, signup trigger, and realtime publication. Then run
   `supabase/migrations/20261229000000_weekly_games_admin.sql` for weekly
   games + admin settings.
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

<!-- weekly games release -->
