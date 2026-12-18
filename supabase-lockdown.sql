-- COR database lock-down: only the server can read or write the database.
--
-- Why: the anon key (NEXT_PUBLIC_SUPABASE_ANON_KEY) ships to every browser and sits in the public repo's history,
-- so any table it can reach can be read or changed by anyone, straight through Supabase, without going through
-- COR's API. Every API route now uses the service-role key (app/lib/auth.ts → serverDb), which bypasses RLS,
-- and the browser only uses Supabase for sign-in. So the public roles need no table access at all.
--
-- RUN ORDER: only AFTER the code that moves every route to the service-role key is live on production
-- (otherwise routes still on the anon key would stop working). Run once in Supabase → SQL Editor.
-- Safe to run again. To undo for one table: grant select, insert, update, delete on public.<table> to anon, authenticated;
-- and alter table public.<table> disable row level security;

begin;

do $$
declare
  r record;
begin
  -- 1. Every table in public: RLS on, every existing policy removed, no grants to the public roles.
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
    execute format('revoke all on table public.%I from anon, authenticated', r.tablename);
  end loop;

  for r in select tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;

  -- 2. Views (e.g. task_last_done) run with their owner's rights, so they'd bypass RLS: no access for public roles.
  for r in select viewname from pg_views where schemaname = 'public' loop
    execute format('revoke all on public.%I from anon, authenticated', r.viewname);
  end loop;
  for r in select matviewname from pg_matviews where schemaname = 'public' loop
    execute format('revoke all on public.%I from anon, authenticated', r.matviewname);
  end loop;

  -- 3. Our own functions in public (e.g. match_documents, which returns document text from every hospital):
  --    callable by the server only.
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      -- leave extension functions (pgvector's operators etc.) alone
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from anon, authenticated, public', r.fn);
    execute format('grant execute on function %s to service_role', r.fn);
  end loop;

  -- 4. Sequences.
  for r in select sequencename from pg_sequences where schemaname = 'public' loop
    execute format('revoke all on sequence public.%I from anon, authenticated', r.sequencename);
  end loop;
end $$;

-- 5. Tables, functions and sequences created later start locked too.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, public;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

-- The server role keeps full access (it bypasses RLS; this just makes sure the grants are there).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

commit;

-- Check: every row should show rls = true, policies = 0, anon_access = false.
select c.relname as table_name,
       c.relrowsecurity as rls,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies,
       has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
         or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete') as anon_access
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'v', 'm')
order by 1;
