-- GDGoC FUNAAB Logo Game schema
-- Run this in Supabase SQL Editor (or `supabase db push`).

create extension if not exists pgcrypto;

-- Profiles -----------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now()
);

-- Auto-create a profile on signup from the display_name metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Rooms --------------------------------------------------------------------
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references auth.users (id),
  phase text not null default 'lobby'
    check (phase in ('lobby', 'round_active', 'round_reveal', 'finished')),
  current_round int not null default 0,
  match_id uuid,
  winner_id uuid references auth.users (id),
  winner_name text,
  created_at timestamptz not null default now()
);

create table public.room_players (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  is_host boolean not null default false,
  alive boolean not null default true,
  points int not null default 0,
  correct_count int not null default 0,
  fastest_ms int,
  eliminated_round int,
  placement int,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- Rounds: one blurred logo shown to ALL alive players at once.
-- answer_name is server-only (column grant revoked below); correct_answer is
-- copied in at reveal time so clients can display it.
create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  match_id uuid not null,
  round_number int not null,
  logo_slug text not null,
  answer_name text not null,
  correct_answer text,
  hint text not null,
  category text not null,
  options jsonb not null,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  duration_ms int not null,
  status text not null default 'active' check (status in ('active', 'revealed')),
  created_at timestamptz not null default now(),
  unique (match_id, round_number)
);

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  choice text not null,
  is_correct boolean not null,
  points int not null default 0,
  response_ms int not null,
  created_at timestamptz not null default now(),
  unique (round_id, user_id)
);

-- One row per player per finished match; feeds the monthly leaderboard.
-- month_key is YYYY-MM in Africa/Lagos time (computed server-side).
create table public.results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null,
  room_id uuid references public.rooms (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  points int not null default 0,
  correct_count int not null default 0,
  fastest_ms int,
  placement int not null,
  is_winner boolean not null default false,
  month_key text not null,
  created_at timestamptz not null default now(),
  unique (match_id, user_id)
);

create index results_month_idx on public.results (month_key, points desc);
create index room_players_room_idx on public.room_players (room_id);
create index rounds_room_idx on public.rounds (room_id, round_number desc);
create index answers_round_idx on public.answers (round_id);

-- Row Level Security ---------------------------------------------------------
-- Game-state writes go through Next.js route handlers using the service
-- role key after session/role checks, so client write policies are minimal.
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.rounds enable row level security;
alter table public.answers enable row level security;
alter table public.results enable row level security;

create policy "profiles readable by authenticated"
  on public.profiles for select to authenticated using (true);
create policy "users insert own profile"
  on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "users update own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "rooms readable by authenticated"
  on public.rooms for select to authenticated using (true);
create policy "room players readable by authenticated"
  on public.room_players for select to authenticated using (true);
create policy "rounds readable by authenticated"
  on public.rounds for select to authenticated using (true);
create policy "results readable by authenticated"
  on public.results for select to authenticated using (true);

-- Answers: you can see your own immediately; everyone else's only after the
-- round is revealed (prevents copying a fast player's choice).
create policy "answers visible own or after reveal"
  on public.answers for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.rounds r
      where r.id = answers.round_id and r.status = 'revealed'
    )
  );

-- Hide the answer column from direct client reads. The service role (used
-- server-side) is unaffected. correct_answer appears only at reveal.
revoke select (answer_name) on public.rounds from authenticated;
revoke select (answer_name) on public.rounds from anon;

-- Realtime -------------------------------------------------------------------
alter publication supabase_realtime add table public.rooms;
alter publication supabase_realtime add table public.room_players;
alter publication supabase_realtime add table public.rounds;
alter publication supabase_realtime add table public.answers;
