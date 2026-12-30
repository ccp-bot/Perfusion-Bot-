-- COR access log: who viewed or changed case data, notes, chats and files, and when (HIPAA audit controls).
-- Written by app/lib/accessLog.ts. Holds record ids only, never patient details or the text of a record.
-- Run once in Supabase → SQL Editor. Safe to run again. Until it has run, COR works as before and logs nothing.

create table if not exists public.access_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  user_id     uuid,
  email       text not null,
  action      text not null,               -- view | create | change | delete
  area        text not null,               -- cases, case-events, chat, ...
  record_ids  text[] not null default '{}',
  group_id    text,
  status      integer not null,            -- the HTTP answer: 200 = done, 403 = refused
  ip          text,
  device      text
);
create index if not exists access_log_at on public.access_log (at desc);
create index if not exists access_log_group on public.access_log (group_id, id desc);
create index if not exists access_log_email on public.access_log (email, id desc);

-- Same lock-down as every other table, plus: even the server can only add and read rows, never edit or erase them.
alter table public.access_log enable row level security;
revoke all on table public.access_log from anon, authenticated, service_role;
grant select, insert on table public.access_log to service_role;
