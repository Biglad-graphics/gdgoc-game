-- Weekly games + admin settings
-- Run this in Supabase SQL Editor once. Safe to re-run.

-- Rooms remember which game they are playing.
alter table public.rooms
  add column if not exists game_type text not null default 'logo_clash';

-- Rounds can now be a logo, a trivia question, 3 clue images, or a rumble
-- question. logo_slug is only used by Logo Clash / rumble logo rounds.
alter table public.rounds
  add column if not exists game_type text not null default 'logo_clash',
  add column if not exists prompt text,
  add column if not exists image_slugs jsonb;
alter table public.rounds alter column logo_slug drop not null;

-- Results remember the game and the Lagos week they were earned in, so the
-- monthly leaderboard can show a per-game / per-week breakdown.
alter table public.results
  add column if not exists game_type text not null default 'logo_clash',
  add column if not exists week_key text;

-- Admin-controlled settings (single row). The admin picks the current game;
-- new rooms use it. Writes go through the server API after an admin check,
-- so clients only get read access.
create table if not exists public.game_settings (
  id int primary key check (id = 1),
  current_game text not null default 'logo_clash',
  rounds_per_match int not null default 10,
  updated_at timestamptz not null default now(),
  updated_by text
);

insert into public.game_settings (id, current_game, rounds_per_match)
values (1, 'logo_clash', 10)
on conflict (id) do nothing;

alter table public.game_settings enable row level security;

drop policy if exists "game settings readable by authenticated" on public.game_settings;
create policy "game settings readable by authenticated"
  on public.game_settings for select to authenticated using (true);
