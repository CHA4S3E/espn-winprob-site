-- 005_document_existing_objects.sql
--
-- Tables the site and poller use that were created by hand in Supabase and never written down in this repo
-- (the poller's own messages mention migrations like 017_... and 020_schedule.sql that aren't here). This file
-- records them, so the database can be rebuilt from the repo.
--
-- Read from the live database's columns (December 2026), not from its original SQL: types are inferred, and
-- indexes, constraints and row-level-security policies beyond the ones the code depends on (the upsert keys)
-- may differ. Every statement is "if not exists", so running it against the live database changes nothing.

-- The regular-season schedule (the poller's saveFullSchedule; playoff weeks are never saved here, so its last
-- week is the end of the regular season -- the site and the desk rely on that).
create table if not exists public.schedule (
  league_id uuid not null references public.leagues (id) on delete cascade,
  year int not null,
  week int not null,
  home_team_id uuid not null references public.teams (id) on delete cascade,
  away_team_id uuid not null references public.teams (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (league_id, year, week, home_team_id)
);

-- Each season's podium: written by the settings page's past-seasons editor, and (from this change on) by the
-- poller once ESPN ranks the final standings. A place is held by a current team or a legacy one.
create table if not exists public.season_results (
  league_id uuid not null references public.leagues (id) on delete cascade,
  year int not null,
  place int not null,
  legacy_team_id uuid,
  live_team_id uuid references public.teams (id) on delete set null,
  primary key (league_id, year, place)
);

-- Teams from seasons before this site existed (the settings page's legacy editor).
create table if not exists public.legacy_teams (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  name text not null,
  color text,
  logo_url text,
  emoji text
);

-- Results from those seasons; each side is a legacy team or a current one.
create table if not exists public.legacy_matchups (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  year int not null,
  week int not null,
  home_legacy_team_id uuid references public.legacy_teams (id) on delete cascade,
  away_legacy_team_id uuid references public.legacy_teams (id) on delete cascade,
  home_live_team_id uuid references public.teams (id) on delete cascade,
  away_live_team_id uuid references public.teams (id) on delete cascade,
  home_score double precision,
  away_score double precision
);

-- The Power Rankings cache (the poller's refreshPowerRatingCache; the Year in Review falls back to computing
-- it in the browser when it's empty).
create table if not exists public.power_rating_history (
  league_id uuid not null references public.leagues (id) on delete cascade,
  year int not null,
  week int not null,
  team_id uuid not null references public.teams (id) on delete cascade,
  score double precision,
  rating double precision,
  std_err double precision,
  games_played int,
  computed_at timestamptz not null default now(),
  primary key (league_id, year, week, team_id)
);

-- When a team's lineup changed mid-matchup (marks on the matchup charts).
create table if not exists public.lineup_changes (
  league_id uuid not null references public.leagues (id) on delete cascade,
  year int not null,
  week int not null,
  matchup_id int not null,
  team_id uuid not null references public.teams (id) on delete cascade,
  ts timestamptz not null default now()
);

-- Not recreated here, only described (their real definitions aren't known from the outside):
--
-- snapshot_summary: one row per league/year/week/matchup/team -- the latest snapshot's league_id, year, week,
--   matchup_id, team_id, is_home, actual_score, expected_score, win_prob, all_starters_done, ts, plus
--   pregame_win_prob and pregame_expected_score from that team's first snapshot of the week. It may be a view,
--   a materialized view or a table kept by a trigger (migration 004's sync function handles all three). Every
--   page reads it instead of the raw snapshots; if it is a plain view over snapshots, an occasional slow read
--   explains the intermittent 500s the pages now retry.
--
-- insert_matchup_snapshot_if_changed(p_league_id, p_year, p_week, p_matchup_id,
--   p_home_team_id, p_home_actual_score, p_home_expected_score, p_home_win_prob, p_home_lineup_fingerprint,
--   p_home_has_pending_pregame, p_away_team_id, p_away_actual_score, ...): the poller's write. Inserts a
--   snapshot pair only when something changed since the matchup's last one, and returns the rows it wrote.
