-- Homing on a shared server: PostgreSQL 15 or later with PostGIS.
-- Not used by the app as shipped, which keeps everything on the device.
-- The column names follow src/schema/index.jsx, so one record maps to one row.

create extension if not exists postgis;

create table teams (
  id    uuid primary key default gen_random_uuid(),
  name  text not null check (length(name) between 1 and 80)
);

create table members (
  team_id  uuid not null references teams on delete cascade,
  user_id  uuid not null,
  role     text not null default 'dispatcher' check (role in ('dispatcher', 'lead')),
  primary key (team_id, user_id)
);

create table cases (
  team_id     uuid not null references teams on delete cascade,
  id          text not null check (id ~ '^[A-Z]{3}-\d{4}$'),
  version     int  not null default 1,
  revision    int  not null default 1,          -- goes up on every write, for conflicts
  town        jsonb not null,
  input       jsonb not null,                    -- the words, the answers, the overrides, the phone's location
  result      jsonb not null,
  outcome     jsonb,
  status      text not null default 'open' check (status in ('open', 'sent', 'found')),
  note        text not null default '' check (length(note) <= 600),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  purge_after timestamptz not null default now() + interval '30 days',
  primary key (team_id, id)
);

create table landmarks (
  id        uuid primary key default gen_random_uuid(),
  team_id   uuid not null references teams on delete cascade,
  kind      text not null,
  name      text not null check (length(name) between 1 and 40),
  gone      boolean not null default false,      -- demolished, and still used in directions
  spot      geography(point, 4326) not null,
  added_by  uuid not null,
  added_at  timestamptz not null default now()
);

-- What each index is for.
create index cases_recent   on cases (team_id, updated_at desc);                       -- the case list
create index cases_open     on cases (team_id, created_at) where status <> 'found';    -- the live board
create index cases_words    on cases using gin (to_tsvector('simple', input ->> 'text')); -- search, in any language
create index cases_purge    on cases (purge_after);                                    -- the nightly delete
create index landmarks_near on landmarks using gist (spot);                            -- "everything within 700 m"
create index members_user   on members (user_id);

-- Who may see what. The user id comes from the signed token, set once per request:
--   select set_config('app.user', '<uuid>', true);
create function app_user() returns uuid language sql stable as $$ select nullif(current_setting('app.user', true), '')::uuid $$;
-- Security definer, so that checking membership doesn't trip over the policy on members itself.
create function app_teams() returns setof uuid language sql stable security definer set search_path = public as $$ select team_id from members where user_id = app_user() $$;
create function app_leads() returns setof uuid language sql stable security definer set search_path = public as $$ select team_id from members where user_id = app_user() and role = 'lead' $$;

alter table teams enable row level security;
alter table members enable row level security;
alter table cases enable row level security;
alter table landmarks enable row level security;

create policy teams_read       on teams     for select using (id in (select app_teams()));
create policy members_read     on members   for select using (team_id in (select app_teams()));
create policy members_lead     on members   for all    using (team_id in (select app_leads())) with check (team_id in (select app_leads()));
create policy cases_read       on cases     for select using (team_id in (select app_teams()));
create policy cases_add        on cases     for insert with check (team_id in (select app_teams()));
create policy cases_change     on cases     for update using (team_id in (select app_teams())) with check (team_id in (select app_teams()));
create policy cases_delete     on cases     for delete using (team_id in (select app_leads()));
create policy landmarks_read   on landmarks for select using (team_id in (select app_teams()));
create policy landmarks_add    on landmarks for insert with check (team_id in (select app_teams()) and added_by = app_user());
create policy landmarks_delete on landmarks for delete using (added_by = app_user() or team_id in (select app_leads()));

-- Two people editing one case: the second write must name the revision it read.
-- No row back means someone else got there first, and the page rolls its change back.
create function save_case(p_team uuid, p_id text, p_revision int, p_status text, p_note text, p_input jsonb, p_result jsonb)
returns setof cases language sql as $$
  update cases set status = p_status, note = p_note, input = p_input, result = p_result, revision = revision + 1, updated_at = now()
  where team_id = p_team and id = p_id and revision = p_revision
  returning *
$$;
