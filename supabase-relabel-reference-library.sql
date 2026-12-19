-- COR reference library relabel (audit F6, Dec 2026). PRODUCTION DATA CHANGE: run only with Clifton's OK.
--
-- What it does: the 3,916 textbook + AmSECT standard chunks loaded in April 2026 (institution_id 'hospital_a',
-- no source_file, no category, no user, no hospital) become the GLOBAL reference library, visible to every
-- hospital's chat through match_reference_library only:
--   institution_id 'GLOBAL', category 'Textbook' or 'Standard', source_file = short book name (app/lib/referenceLibrary.ts).
-- Content, embeddings and metadata are not touched. A backup of the three changed columns is kept in
-- reference_library_relabel_backup (server-only), so the undo at the bottom puts every row back exactly.
--
-- RUN ORDER: 1) supabase-match-reference-library.sql (makes the normal search leave these rows out), 2) this file,
-- 3) merge the PR. Steps 2 and 3 can swap: old code + relabel = the books stay unused; new code without the relabel
-- = no reference passages. Never run this file before step 1. Safe to run twice (the WHERE only matches old rows).

begin;

create table if not exists public.reference_library_relabel_backup (
  id bigint primary key,
  institution_id text,
  category text,
  source_file text,
  saved_at timestamptz default now()
);
alter table public.reference_library_relabel_backup enable row level security;
revoke all on public.reference_library_relabel_backup from anon, authenticated;

with books(source, name, category) as (
  values
    ('2023 AmSECT S&G for Perfusion Practice_Digital edition.pdf', 'AmSECT Standards and Guidelines for Perfusion Practice', 'Standard'),
    ('AmSECT_MCS_SG_2016_regulatory final.pdf', 'AmSECT Standards and Guidelines for Mechanical Circulatory Support', 'Standard'),
    ('Pediatric Standards & Guidelines 2025-03-19 (1).pdf', 'AmSECT Standards and Guidelines for Pediatric and Congenital Perfusion Practice', 'Standard'),
    ('DO2 Reference Chart pdf.pdf', 'Oxygen Delivery Calculation Chart', 'Standard'),
    ('Orientation and Onboarding Template_docx.pdf', 'Orientation and Onboarding Template', 'Standard'),
    ('Supply Management Resource.pdf', 'Supply Chain Management Resource', 'Standard'),
    ('Barbara J. Aehlert - ACLS Study Guide-Elsevier (2021).pdf', 'ACLS Study Guide, sixth edition', 'Textbook'),
    ('David Taggart, Yasir Abu-Omar - Core Concepts in Cardiac Surgery-Oxford University Press (2018) (1).pdf', 'Core Concepts in Cardiac Surgery', 'Textbook'),
    ('Florian Falter, Albert C. Perrino, Jr., Robert A. Baker - Cardiopulmonary Bypass-Cambridge University Press (2022).pdf', 'Cardiopulmonary Bypass (Falter, Perrino and Baker), second edition', 'Textbook'),
    ('Glenn P. Gravlee, Karsten Bartels, Andrew D. Shaw - Hensley’s Practical Approach to Cardiothoracic Anesthesia-LWW Wolters Kluwer (2018).pdf', 'Hensley''s Practical Approach to Cardiothoracic Anesthesia, sixth edition', 'Textbook'),
    ('Linda B. Mongero, James R. Beck - On Bypass_ Advanced Perfusion Techniques (Current Cardiac Surgery)-Humana Press (2008).pdf', 'On Bypass: Advanced Perfusion Techniques', 'Textbook'),
    ('Mulroney, Susan E._Myers, Adam K._Netter, Frank Henry - Netter''s essential physiology-Elsevier (2016).pdf', 'Netter''s Essential Physiology, second edition', 'Textbook'),
    ('Terence Gourlay, Serdar Gunaydin - Minimized cardiopulmonary bypass techniques and technologies.pdf', 'Minimized Cardiopulmonary Bypass Techniques and Technologies', 'Textbook'),
    ('- Extracorporeal Life Support-The ELSO Red Book, 6e-Extracorporeal Life Support Organization (2022).pdf', 'ELSO Red Book (Extracorporeal Life Support), sixth edition', 'Textbook'),
    ('Gregory S. Matte - Perfusion for Congenital Heart Surgery_ Notes on Cardiopulmonary Bypass for a Complex Patient Population-Wiley-Blackwell (2015).pdf', 'Perfusion for Congenital Heart Surgery (Matte)', 'Textbook')
)
insert into public.reference_library_relabel_backup (id, institution_id, category, source_file)
select d.id, d.institution_id, d.category, d.source_file
from documents d join books b on b.source = d.metadata->>'source'
where d.institution_id = 'hospital_a' and d.source_file is null and d.user_id is null and d.group_id is null
on conflict (id) do nothing;

with books(source, name, category) as (
  values
    ('2023 AmSECT S&G for Perfusion Practice_Digital edition.pdf', 'AmSECT Standards and Guidelines for Perfusion Practice', 'Standard'),
    ('AmSECT_MCS_SG_2016_regulatory final.pdf', 'AmSECT Standards and Guidelines for Mechanical Circulatory Support', 'Standard'),
    ('Pediatric Standards & Guidelines 2025-03-19 (1).pdf', 'AmSECT Standards and Guidelines for Pediatric and Congenital Perfusion Practice', 'Standard'),
    ('DO2 Reference Chart pdf.pdf', 'Oxygen Delivery Calculation Chart', 'Standard'),
    ('Orientation and Onboarding Template_docx.pdf', 'Orientation and Onboarding Template', 'Standard'),
    ('Supply Management Resource.pdf', 'Supply Chain Management Resource', 'Standard'),
    ('Barbara J. Aehlert - ACLS Study Guide-Elsevier (2021).pdf', 'ACLS Study Guide, sixth edition', 'Textbook'),
    ('David Taggart, Yasir Abu-Omar - Core Concepts in Cardiac Surgery-Oxford University Press (2018) (1).pdf', 'Core Concepts in Cardiac Surgery', 'Textbook'),
    ('Florian Falter, Albert C. Perrino, Jr., Robert A. Baker - Cardiopulmonary Bypass-Cambridge University Press (2022).pdf', 'Cardiopulmonary Bypass (Falter, Perrino and Baker), second edition', 'Textbook'),
    ('Glenn P. Gravlee, Karsten Bartels, Andrew D. Shaw - Hensley’s Practical Approach to Cardiothoracic Anesthesia-LWW Wolters Kluwer (2018).pdf', 'Hensley''s Practical Approach to Cardiothoracic Anesthesia, sixth edition', 'Textbook'),
    ('Linda B. Mongero, James R. Beck - On Bypass_ Advanced Perfusion Techniques (Current Cardiac Surgery)-Humana Press (2008).pdf', 'On Bypass: Advanced Perfusion Techniques', 'Textbook'),
    ('Mulroney, Susan E._Myers, Adam K._Netter, Frank Henry - Netter''s essential physiology-Elsevier (2016).pdf', 'Netter''s Essential Physiology, second edition', 'Textbook'),
    ('Terence Gourlay, Serdar Gunaydin - Minimized cardiopulmonary bypass techniques and technologies.pdf', 'Minimized Cardiopulmonary Bypass Techniques and Technologies', 'Textbook'),
    ('- Extracorporeal Life Support-The ELSO Red Book, 6e-Extracorporeal Life Support Organization (2022).pdf', 'ELSO Red Book (Extracorporeal Life Support), sixth edition', 'Textbook'),
    ('Gregory S. Matte - Perfusion for Congenital Heart Surgery_ Notes on Cardiopulmonary Bypass for a Complex Patient Population-Wiley-Blackwell (2015).pdf', 'Perfusion for Congenital Heart Surgery (Matte)', 'Textbook')
)
update documents d
set institution_id = 'GLOBAL', category = b.category, source_file = b.name
from books b
where b.source = d.metadata->>'source'
  and d.institution_id = 'hospital_a' and d.source_file is null and d.user_id is null and d.group_id is null;

-- Check before committing: expect 3,857 Textbook + 59 Standard = 3,916 rows, and 0 left behind.
select category, count(*) from documents where institution_id = 'GLOBAL' and category in ('Textbook', 'Standard') group by 1;
select count(*) as left_behind from documents where institution_id = 'hospital_a' and source_file is null and user_id is null;

commit;

-- ── UNDO (puts every row back exactly as it was) ──
-- begin;
-- update documents d set institution_id = b.institution_id, category = b.category, source_file = b.source_file
-- from public.reference_library_relabel_backup b where b.id = d.id;
-- commit;
