# COR Roadmap

The single backlog for COR. Claude Code sessions, project threads and scheduled tasks read this file
(after `CLAUDE.md`) before starting work. Tick boxes as work ships; the weekly brief keeps it current.

Last updated: 2026-12-18

## How the repo docs fit together

| File | What it holds |
|---|---|
| `CLAUDE.md` | Standing orders: stack, structure, rules, gotchas |
| `docs/ROADMAP.md` | This file: what's next, by lane |
| `docs/DECISIONS.md` | Why COR is built the way it is |
| `docs/CHANGELOG.md` | What shipped, by week |
| `docs/IFU-QUEUE.md` | IFUs the IFU scout found, waiting for review and upload to the Global Library |
| `docs/SCHEDULED-TASKS.md` | The recurring jobs that watch COR, and their prompts |
| `evals/` | Test questions built from flagged wrong answers (Reports) |

## Rules for threads and scheduled tasks

- **Never push to `main`.** `main` auto-deploys to production (www.cor-perfusion.com / perfusion-bot.vercel.app).
- Work on a branch and open a PR. Vercel builds a preview link for every branch; check it before merging.
- Report-only unless a task says otherwise. Do not change Supabase data, Vercel settings or app code on a schedule.
- Follow `CLAUDE.md` → Key Development Rules (complete file replacements, case-sensitive filenames, etc.).

---

## P0 — Safety and security (before onboarding more hospitals)

- [ ] **Answer check (Safety check 1)** — branch `safety/answer-check`: quoted source line + number check + label
      check on every answer that uses document numbers; withheld answers are filed as Reports. Merge after preview test.
- [ ] **Upload check (Safety check 2)**: read PDF/Word/image pages as images, rewrite tables as labeled rows, flag
      duplicate headers, overlapping or gapped ranges and row/column mismatches; admin approves before a document is
      searchable. (Cause of the Dec 18 cannula incident: `unpdf` flattens tables and drops empty cells.)
- [ ] **Add `/api/document` (and the other read routes) to the caller check below**, and serve original files through
      signed links instead of public ones.
- [x] **Verify the caller on the server for every owner/admin action** (Dec 18, branch `claude/project-thread-yt6a76`).
      `app/lib/auth.ts` checks the `Authorization: Bearer` session token and reads `group_members.role`;
      `app/components/AuthFetch.tsx` adds the token to every `/api/` call. Done for `/api/upload`, `/api/global-library`,
      `/api/teach`, `/api/reports`, `/api/control-center`, `/api/whatsapp-times`, `/api/groups`, `/api/groups/members`,
      `/api/checklists` (write), `/api/chat`, `/api/daily-tasks` (+ export). Also fixed `/api/groups` PATCH treating every
      member as owner (`requesterRole = requesterRole`).
- [x] **Same caller check for the per-user routes** (Dec 18): every route now takes the caller from the session token;
      downloads opened as plain links use a 2-minute ticket (`/api/download-ticket`, `app/lib/apiDownload.ts`).
- [ ] **Move writes off the public anon key + lock RLS** — code done (Dec 18: every route uses the service-role
      client). **Run `supabase-lockdown.sql` in the SQL Editor after that deploy is live**, then check its last query.
- [ ] Originals bucket (`storage: originals`) is public: uploaded PDFs are readable by anyone with the link (the
      link has a random id). Make it private and serve signed links.
- [ ] **Make the GitHub repo private** (Settings → General → Danger Zone → Change repository visibility).
      Vercel and Claude keep working. Current files have no keys in them; an OpenAI key and the Supabase anon key sit in
      2026-03 history (`upload-pdf.mjs`); the OpenAI key was already revoked.
- [ ] Audit every global row (`documents` where `institution_id = 'GLOBAL'`: taught rules in category `Protocol`,
      Global Library in `Equipment`) and confirm each one is yours. `uploaded_by` is taken from the request, so it
      can't be trusted on its own — read the content.

## Lane 1 — Build

- [ ] Staffing notifications (7:30 am / 3:30 pm "need extra staff?" prompts)
  - [ ] Phase 1: PWA shell (manifest + service worker; iOS needs Add to Home Screen)
  - [ ] Phase 2: Web push (VAPID keys, subscriptions table)
  - [ ] Phase 3: pg_cron schedule + broadcast fan-out with claim-locking; COR chat intent branch
  - [ ] Department onboarding session for home-screen install
- [x] Daily Task Assistant: checklist card, per-item equipment checks, inventory, Excel export (Dec 11–18)
- [ ] Daily Task Assistant: printable/fillable paper copy for staff
- [ ] Google Play release (Android shell + signing workflow shipped Dec 14)
  - [ ] Organization developer account (uses the Marschel Perfusion Services D-U-N-S)
  - [ ] Upload key in repo secrets → signed .aab → internal testing track (no Android phone: use a tester or an emulator)
- [x] New conversation button
- [x] Multi-user groups with Owner / Admin / Worker roles, hospital switcher
- [ ] Logbook voice mode — talk through a case, COR summarizes and asks follow-ups
- [ ] Image analysis — cannulation / circuit photos
- [ ] Case log stats dashboard — bypass times, temps, cases per month
- [ ] Mobile polish pass (safe-area fixes shipped Jul 13; full pass still open)

## Lane 2 — Answer quality

- [x] Hybrid retrieval (semantic + keyword) — Jun 17
- [x] Taught rules always loaded as authoritative corrections — Jun 17
- [x] Mandatory SOURCES line + clickable source chips — Jul 9
- [ ] `evals/`: first 25 test questions from open Reports (question, bad answer, what's wrong, correct answer)
- [ ] Eval runner script: re-ask each question, check the answer and that it cites a source
- [ ] Reranker (Cohere Rerank) after hybrid retrieval
- [x] Filter by hospital inside the semantic search (`match_documents_scoped`, Dec 19 — audit F2). The keyword
      pass still searches every hospital, then filters

## Lane 3 — Knowledge base

- [ ] Fill in "Our equipment" in `docs/IFU-QUEUE.md` so the IFU scout covers the department's devices first
- [ ] Upload approved IFUs to the Global Library (owner-only, platform-wide)
- [ ] When a newer IFU revision is found, replace the old one (archive, don't stack versions)
- [ ] Check manufacturer terms before serving IFU text to other hospitals
- [ ] AmSECT Standards & Guidelines: confirm the version in COR is current

## Lane 4 — Reliability and cost

- [ ] Connect COR's Supabase project (`sqnosvhrvctucmvrogev`) to Claude's Supabase connector — today it only sees Mic'd Up,
      so scheduled tasks can't read Reports or check database health
- [ ] Monthly spend check: Anthropic + OpenAI dashboards (no connector; manual)

## Lane 5 — Business

- [ ] Plain-English version of the COR positioning document
- [ ] Google Play listing live (see Lane 1)
- [x] www.cor-perfusion.com live on Vercel (apex redirects to www)
- [ ] Landing page `/welcome` → leads: follow-up process
