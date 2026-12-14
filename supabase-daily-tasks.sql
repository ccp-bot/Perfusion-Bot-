-- ============================================================================
-- COR Daily Task Assistant — run once in the Supabase SQL Editor
-- Creates: daily_tasks (task list), task_completions (who did what, when),
--          equipment_items (location, item, tag, expiration), task_last_done (view)
-- Then loads the UC Davis task list (part 2) and, optionally, equipment (part 3).
-- Safe to run again: tables use IF NOT EXISTS and the task seed updates in place.
-- ============================================================================

-- ── PART 1: TABLES ──────────────────────────────────────────────────────────

-- Task list: ID, name, how often, when due
create table if not exists public.daily_tasks (
  id          uuid primary key default gen_random_uuid(),
  group_id    bigint not null,                        -- hospital group (groups.id)
  task_code   text not null,                          -- 'D-01', 'W-02', 'Q-01'
  name        text not null,                          -- '7 am update'
  frequency   text not null check (frequency in ('daily', 'weekly', 'quarterly')),
  due_rule    text not null,                          -- shown to staff: 'Every day', 'Tuesdays', 'First full week of Jan, Apr, Jul, Oct'
  weekdays    smallint[] not null default '{0,1,2,3,4,5,6}'
              check (weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),  -- daily: days it applies; weekly: due day(s). 0=Sun … 6=Sat
  months      smallint[] not null default '{1,4,7,10}'
              check (months <@ '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[]),  -- quarterly: months whose first full week it's due
  details     text,                                   -- full rule text from the checklist (COR reads this)
  sort_order  int not null default 0,
  active      boolean not null default true,
  start_date  date not null default (now() at time zone 'America/Los_Angeles')::date,  -- nothing before this counts as overdue
  equipment_category text,                            -- tapping the task opens this equipment group (ECMO, Cart, Liver)
  created_at  timestamptz not null default now(),
  unique (group_id, task_code)
);
alter table public.daily_tasks add column if not exists equipment_category text;

-- Completion log: task, date/time, who did it
create table if not exists public.task_completions (
  id               uuid primary key default gen_random_uuid(),
  group_id         bigint not null,
  task_id          uuid not null references public.daily_tasks(id) on delete cascade,
  task_code        text not null,
  completed_at     timestamptz not null default now(),
  completed_on     date not null,                     -- the department's local date (Pacific)
  done_by_name     text not null,                     -- who did it
  done_by_user_id  uuid,                              -- set when the person logging did it themselves
  logged_by_email  text,                              -- who told COR
  note             text,
  created_at       timestamptz not null default now()
);
create index if not exists task_completions_task_idx  on public.task_completions (task_id, completed_at desc);
create index if not exists task_completions_group_idx on public.task_completions (group_id, completed_on desc);

-- Equipment list: location, item, tag, expiration date
create table if not exists public.equipment_items (
  id               uuid primary key default gen_random_uuid(),
  group_id         bigint not null,
  location         text not null,
  item             text not null,
  tag              text,
  expiration_date  date,
  notes            text,
  category         text,                              -- which task dropdown it's in: ECMO, Cart, Liver (or none)
  updated_by       text,                              -- last person who changed it
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
alter table public.equipment_items add column if not exists category text;
alter table public.equipment_items add column if not exists sort_order int;  -- manual order in its dropdown; empty = after, by name
alter table public.equipment_items add column if not exists does_not_expire boolean not null default false;  -- e.g. ECMO 1/4" dry, Cell saver
create index if not exists equipment_items_group_exp_idx on public.equipment_items (group_id, expiration_date);

-- Per-item checks: one row per equipment item per day (Check ECMOs / carts / liver set up)
create table if not exists public.equipment_checks (
  id               uuid primary key default gen_random_uuid(),
  group_id         bigint not null,
  equipment_id     uuid not null references public.equipment_items(id) on delete cascade,
  checked_on       date not null,                     -- the department's local date (Pacific)
  checked_at       timestamptz not null default now(),
  checked_by_name  text not null,
  logged_by_email  text,
  created_at       timestamptz not null default now(),
  unique (equipment_id, checked_on)
);
create index if not exists equipment_checks_group_day_idx on public.equipment_checks (group_id, checked_on);

-- Most recent completion of each task (what the due/overdue math runs on)
create or replace view public.task_last_done with (security_invoker = on) as
  select distinct on (task_id) task_id, group_id, completed_at, completed_on, done_by_name
  from public.task_completions
  order by task_id, completed_at desc;

-- Lock the tables to the server: row-level security on, no public policies.
-- COR's API reads/writes them with SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS.
alter table public.daily_tasks      enable row level security;
alter table public.task_completions enable row level security;
alter table public.equipment_items  enable row level security;
alter table public.equipment_checks enable row level security;


-- ── PART 2: UC DAVIS TASK LIST ──────────────────────────────────────────────
-- Finds your group by name. If your group isn't named with "Davis", change the
-- ilike pattern below (run  select id, name from groups;  to see the names).

do $$
declare g public.groups.id%type;
begin
  select id into g from public.groups where name ilike '%davis%' order by created_at limit 1;
  if g is null then
    raise notice 'No group with "Davis" in its name — edit the pattern in PART 2 and run it again.';
    return;
  end if;

  insert into public.daily_tasks (group_id, task_code, name, frequency, due_rule, weekdays, months, sort_order) values
    (g, 'D-01', '7 am update',     'daily',     'Every day',                              '{0,1,2,3,4,5,6}', '{1,4,7,10}', 1),
    (g, 'D-02', 'Backup Pump',     'daily',     'Every day',                              '{0,1,2,3,4,5,6}', '{1,4,7,10}', 2),
    (g, 'D-03', 'Check stock',     'daily',     'Every day',                              '{0,1,2,3,4,5,6}', '{1,4,7,10}', 3),
    (g, 'D-04', 'Check ECMOs',     'daily',     'Every day',                              '{0,1,2,3,4,5,6}', '{1,4,7,10}', 4),
    (g, 'D-05', 'Check carts',     'daily',     'Every day',                              '{0,1,2,3,4,5,6}', '{1,4,7,10}', 5),
    (g, 'D-06', 'Check liver set up', 'daily',  'Every day',                              '{0,1,2,3,4,5,6}', '{1,4,7,10}', 6),
    (g, 'W-01', 'QCs',             'weekly',    'Tuesdays',                               '{2}',             '{1,4,7,10}', 11),
    (g, 'W-02', 'Database check',  'weekly',    'Thursdays',                              '{4}',             '{1,4,7,10}', 12),
    (g, 'W-03', 'Trash',           'weekly',    'Fridays',                                '{5}',             '{1,4,7,10}', 13),
    (g, 'Q-01', 'Clean pumps',     'quarterly', 'First full week of Jan, Apr, Jul, Oct',  '{0,1,2,3,4,5,6}', '{1,4,7,10}', 21)
  on conflict (group_id, task_code) do update set
    name = excluded.name, frequency = excluded.frequency, due_rule = excluded.due_rule,
    weekdays = excluded.weekdays, months = excluded.months, sort_order = excluded.sort_order, active = true;

  -- Tasks that open an equipment dropdown
  update public.daily_tasks set equipment_category = 'ECMO'  where group_id = g and task_code = 'D-04';
  update public.daily_tasks set equipment_category = 'Cart'  where group_id = g and task_code = 'D-05';
  update public.daily_tasks set equipment_category = 'Liver' where group_id = g and task_code = 'D-06';

  -- Liver set up items (ECMO circuits and carts are added from the checklist card or by pasting them into COR)
  insert into public.equipment_items (group_id, category, location, item, updated_by)
  select g, 'Liver', 'Liver set up', v.item, 'Initial load'
  from (values ('Neck cannula bag'), ('Liver bypass bag'), ('Liver circuit')) as v(item)
  where not exists (select 1 from public.equipment_items e where e.group_id = g and e.category = 'Liver' and e.item = v.item);

  raise notice 'Loaded 10 tasks for group %', g;
end $$;

-- Daily tasks are set to every day, weekends included. If a daily task is weekdays only:
--   update public.daily_tasks set weekdays = '{1,2,3,4,5}', due_rule = 'Weekdays' where task_code = 'D-01';


-- ── PART 3 (OPTIONAL): STARTING EQUIPMENT ───────────────────────────────────
-- Easiest: paste your equipment check into COR ("Here's our equipment list: …")
-- and it loads it for you. Or fill in rows here and run this block.
--
-- insert into public.equipment_items (group_id, location, item, tag, expiration_date, updated_by)
-- select g.id, v.location, v.item, v.tag, v.expiration_date::date, 'Initial load'
-- from (select id from public.groups where name ilike '%davis%' order by created_at limit 1) g,
-- (values
--   ('ECMO cart 1', 'Oxygenator',   '4471', '2027-03-31'),
--   ('OR43',        'Circuit pack', '22',   '2026-12-17')
-- ) as v(location, item, tag, expiration_date);


-- ── CHECK ───────────────────────────────────────────────────────────────────
select g.name as hospital, t.task_code, t.name, t.frequency, t.due_rule
from public.daily_tasks t join public.groups g on g.id = t.group_id
order by g.name, t.sort_order;
