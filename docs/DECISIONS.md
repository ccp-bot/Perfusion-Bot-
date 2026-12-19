# COR Design Decisions

Why COR is built the way it is. Read before changing retrieval, scheduling, auth, ingestion or the build.
Add new entries at the top of the right section: date — decision — why.

## Product and safety

- **COR is decision support for licensed professionals, not a clinical replacement.** Every answer cites a source;
  the disclaimer and third-party-AI consent are versioned (`corConsent_v2`, Jul 9) so App Store review and users see it.
- **Knowledge comes only from what is put into COR** (books, standards, IFUs, institution protocols), not the open web.
- **Per-hospital isolation.** A hospital's protocols, logbook and team chat never surface for another hospital.
  Two cross-institution leaks were fixed (Jul 13, Jul 15) — any retrieval change must keep the group filter.
- **Three teaching scopes** (Jun 17): personal / company / global. Global rules and the Global Library are owner-only.
- **WhatsApp team chat is a separate, private brain** (Jul 27): used only when the perfusionist asks about the chat;
  owner-only for now.

## Retrieval and answers

- **Textbooks: own words, short quotes, always cited — in their own section** (Dec 19, audit F6): the 3,916 legacy
  textbook + AmSECT chunks ('hospital_a', unused) become the GLOBAL reference library (category Textbook / Standard).
  Clifton's rule: COR explains a textbook in its own words, quotes at most a sentence or two, and names the book +
  edition like a research paper; AmSECT standards are free public PDFs and may be quoted. Five before/after runs showed
  that mixing book passages into the main answer either let book-credited numbers skip the check or, with a strict
  check, threw most answers away (13/16 answered twice). So the main answer is made exactly as before, and a separate
  parallel call writes a short "From the textbooks" section that must pass the strict check on its own, or is dropped.
  Run 7 then showed a garbled scanned formula reaching the user written out in words ("equals ... divided by"), which a
  number check can't see. So the section is concepts only: code drops any bullet with a number or formula. Values come
  from hospital documents; book values can come back once the books are re-loaded as clean text with page numbers.
  Run 8: with no numbers, nothing was being checked, and 5 of 13 sections had an unsupported line. So a second call
  now reads every bullet against its passage (supported by the book it names, same strength of wording, setting
  labelled) and removes the ones that fail, as it does with copied bullets; if that call fails, no section.
  Chunks carry no page numbers, so COR never gives page or chapter numbers. `app/lib/textbookNotes.ts`.
- **Answer check before any number is shown** (Dec 18): after COR gave the chest column of a pediatric ECMO chart as
  "femoral" cannulas (a flattened PDF table), every number taken from the knowledge base must come with a word-for-word
  QUOTE from a retrieved chunk; code checks the quote and the numbers, and a second Claude pass checks each value sits
  under the same label (femoral/central, arterial/venous, BSA band). Fail → the answer is withheld, the document text is
  shown and a Report is filed. Chosen over trusting retrieval alone because hospitals will upload documents the owner
  never reviews. `app/lib/answerCheck.ts`.
- **Retrieval before generation** — what gets pulled is the highest-leverage control (pull the right chart before the case).
- **Hybrid search** (Jun 17): semantic + keyword pass, so a named protocol (e.g. a surgeon's name) always surfaces.
  Match threshold lowered 0.65 → 0.4 (Jun 16) because relevant protocols were being dropped on normal phrasing.
- **Taught rules always load** (Jun 17), injected as authoritative corrections, not dependent on RAG matching;
  applied silently rather than announced.
- **Mandatory SOURCES line** (Jul 9): COR must attribute to the specific retrieved document and must not label general
  knowledge as an institutional protocol (mis-attribution was judged dangerous).
- **Flagged answers are the feedback loop**: Reports → taught corrections → eval set.
- **Wide retrieval, then filter** (Dec 18): `match_documents` asks for 60 matches and the keyword pass 100 rows because
  both search every hospital and are filtered afterwards. Moving the filter into SQL is on the roadmap.
- **Exact, hospital-scoped search in SQL** (Dec 19, audit F2): `match_documents_scoped` applies the same visibility
  rules as `inGroup()` before scoring, so each call reads ~6x less (the old scan of every row drained Supabase Disk IO
  Dec 18-19). No approximate vector index: Clifton's rule is that answers must not get worse, and ivfflat/HNSW can
  silently drop matches. Tested on 24 real past questions x 3 users: every document the old search found is still
  found, in the same order.

## Scheduling and notifications

- **pg_cron over Vercel cron** for user-facing schedules (staffing prompts, checklist rollover) — timezone/DST reliability.
- **Staffing prompts**: claim-locking (first responder locks it), mandatory confirmation, visible attribution.
- **Scheduled prompts and broadcast fan-out stay separate** — different permission concerns.
- **Claude scheduled tasks are for running the business** (health checks, briefs, IFU scouting), never for staff-facing
  features, and never push to `main`.
- **Daily tasks: "today" is Pacific time** (`DEPT_TIMEZONE`, default America/Los_Angeles).

## Daily Task Assistant (Dec 11–18)

- **COR is the master equipment list**; the Excel sheet is import/export only.
- **Only owners/admins add or remove equipment** (enforced on the server); everyone can edit dates, tags, notes.
- **A cart with no expiration date counts as expired**; inventory with no date is flagged "Needs date" —
  unless switched to "Doesn't expire".
- **A "what do I need to do today" request always gets the checklist**, even in WhatsApp mode or mid case-log.

## Build, deploy and mobile

- **API routes identify the caller from the session token, never from the request body** (Dec 18): the browser adds
  `Authorization: Bearer <Supabase access token>` to every `/api/` call (`app/components/AuthFetch.tsx`), and routes call
  `getCaller(req)` / `getGroupRole()` in `app/lib/auth.ts`. Scripts outside the app send either a user's access token
  or the service-role key (acts as the platform owner — whoever holds it already has full database access).
  Why: emails and roles in the body can be typed by anyone, and the repo is public.

- **Push to `main` = production deploy** (Vercel auto-deploy). Work on branches.
- **iOS and Android are Capacitor shells that load the live site**, so most updates need no store release.
  Rebuild Android only when the shell changes.
- **PDF text extraction uses `unpdf`** (Jul 10) — `pdf-parse` crashes in Vercel serverless.
- **Original uploaded files are stored in Supabase Storage** (`originals`) so the source viewer shows the real document.
- **Google Play needs an Organization developer account** for medical apps (D-U-N-S required).

## Hard-won learnings

- File names are case-sensitive on Vercel in production.
- Web Speech API (mic) only works over HTTPS, not localhost.
- Auto-save must pass the final messages array inside `sendMessage`, not via `useEffect`.
- PowerShell doesn't support `&&` — run git commands one at a time.
- Anthropic API credits are billed separately from a Claude.ai subscription.
- Never hardcode keys in scripts (an OpenAI key committed in March was auto-revoked by OpenAI; fixed Jun 16).
