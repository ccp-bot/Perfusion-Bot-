-- COR reference library search (audit F6, Dec 2026). Run once in Supabase -> SQL Editor. Safe to run again.
--
-- The reference library = published textbooks (category 'Textbook') and professional standards (category
-- 'Standard'), stored as institution_id 'GLOBAL' (see app/lib/referenceLibrary.ts). The chat searches it on its own
-- and adds the top few passages AFTER the usual documents, so a textbook never pushes a hospital protocol, IFU or
-- note out of the answer. Like match_documents_scoped this is an EXACT search: no approximate index, every
-- reference row is scored, same similarity expression (1 - cosine distance).
--
-- RUN ORDER: run this file BEFORE supabase-relabel-reference-library.sql. It also re-creates
-- match_documents_scoped (from supabase-match-documents-scoped.sql) with one added line that leaves the reference
-- rows out; until the relabel runs no row is in the reference library, so search results do not change.
-- Until this file runs, the chat simply gets no reference passages (and logs [retrieval] match_reference_library).
-- To undo: drop function public.match_reference_library(vector, double precision, integer);

create or replace function public.match_reference_library(
  query_embedding vector(1536),
  match_threshold double precision,
  match_count integer
)
returns table (
  id bigint,
  content text,
  source_file text,
  category text,
  group_id bigint,
  institution_id text,
  user_id uuid,
  archived boolean,
  similarity double precision
)
language sql
stable
set search_path = public, extensions
as $$
  with visible as (
    select d.id, d.embedding
    from documents d
    where d.institution_id = 'GLOBAL'
      and d.category in ('Textbook', 'Standard')
      and coalesce(d.archived, false) = false
      and d.embedding is not null
    offset 0  -- read embeddings only for the rows that passed the filter (see match_documents_scoped)
  ),
  scored as (
    select v.id, 1 - (v.embedding <=> query_embedding) as similarity
    from visible v
    where 1 - (v.embedding <=> query_embedding) > match_threshold
    order by similarity desc, v.id
    limit match_count
  )
  select d.id, d.content, d.source_file, d.category, d.group_id, d.institution_id, d.user_id, d.archived, s.similarity
  from scored s
  join documents d on d.id = s.id
  order by s.similarity desc, s.id;
$$;

revoke execute on function public.match_reference_library(vector, double precision, integer) from anon, authenticated, public;
grant execute on function public.match_reference_library(vector, double precision, integer) to service_role;

create or replace function public.match_documents_scoped(
  query_embedding vector(1536),
  match_threshold double precision,
  match_count integer,
  p_group_id text,              -- active hospital (groups.id) or null
  p_user_id text,               -- signed-in user's id or null
  p_include_team_chat boolean default false  -- true only when the question explicitly asks about the team chat
)
returns table (
  id bigint,
  content text,
  source_file text,
  category text,
  group_id bigint,
  institution_id text,
  user_id uuid,
  archived boolean,
  similarity double precision
)
language sql
stable
set search_path = public, extensions
as $$
  with visible as (
    -- Same rules as inGroup() in app/api/chat/route.ts:
    --   platform-wide GLOBAL docs, this hospital's docs, or the user's own docs (untagged, or tagged to this hospital);
    --   never archived; team chat only for its uploader and only when asked about.
    select d.id, d.embedding
    from documents d
    where coalesce(d.archived, false) = false
      and (
        d.institution_id = 'GLOBAL'
        or (p_group_id is not null and p_group_id <> '' and d.group_id::text = p_group_id)
        or (p_user_id is not null and p_user_id <> '' and d.user_id is not null and d.user_id::text = p_user_id
            and (d.group_id is null or d.group_id::text = p_group_id))
      )
      and (
        d.category is distinct from 'TeamChat'
        or (p_include_team_chat and d.user_id::text = p_user_id)
      )
      -- Reference library (textbooks + standards, audit F6) is searched separately by match_reference_library.
      and not (coalesce(d.institution_id, '') = 'GLOBAL' and coalesce(d.category, '') in ('Textbook', 'Standard'))
    -- "offset 0" keeps Postgres from pushing the similarity test down into this scan, so embeddings are only
    -- read for the rows that passed the filter above (otherwise it scores every row first).
    offset 0
  ),
  scored as (
    select v.id, 1 - (v.embedding <=> query_embedding) as similarity
    from visible v
    where 1 - (v.embedding <=> query_embedding) > match_threshold
    order by similarity desc, v.id
    limit match_count
  )
  select d.id, d.content, d.source_file, d.category, d.group_id, d.institution_id, d.user_id, d.archived, s.similarity
  from scored s
  join documents d on d.id = s.id
  order by s.similarity desc, s.id;
$$;

-- Server only (same as every other function in public after supabase-lockdown.sql).
revoke execute on function public.match_documents_scoped(vector, double precision, integer, text, text, boolean) from anon, authenticated, public;
grant execute on function public.match_documents_scoped(vector, double precision, integer, text, text, boolean) to service_role;
