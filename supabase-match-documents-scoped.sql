-- COR document search, scoped to the caller's hospital INSIDE the database (audit item F2).
--
-- Why: match_documents compares the question with EVERY row in documents (every hospital, the 3,916 legacy
-- textbook chunks, archived rows) and the chat route then throws most of the 60 matches away in JavaScript.
-- Each call read ~35,500 buffers (~280 MB) and drained Supabase Disk IO on Dec 18-19.
--
-- match_documents_scoped applies the SAME visibility rules as inGroup() in app/api/chat/route.ts first, and only
-- then compares the question with the rows that are left (about 670 rows for UC Davis, ~5,500 buffers).
-- The search is still EXACT: no approximate index (ivfflat/HNSW) is used, every visible row is scored, and the
-- similarity is the same expression as match_documents (1 - cosine distance), so scores are identical.
--
-- RUN ORDER: any time (before or after the code). Until it exists, the chat route falls back to match_documents.
-- Run once in Supabase -> SQL Editor. Safe to run again. Changes no data and does not touch match_documents.
-- Dec 2026 (audit F6): also leaves out the reference library (GLOBAL rows with category Textbook or Standard), which
-- match_reference_library (supabase-match-reference-library.sql) searches on its own. Before the relabel no row has
-- those categories, so this line changes nothing until supabase-relabel-reference-library.sql runs.
-- To undo: drop function public.match_documents_scoped(vector, double precision, integer, text, text, boolean);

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
