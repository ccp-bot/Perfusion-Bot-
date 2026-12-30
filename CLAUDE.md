@AGENTS.md
# COR - Cardiovascular Perfusion AI Assistant

## Project Overview
A specialized AI chatbot for cardiovascular perfusionists built with Next.js, deployed on Vercel.
Live URL: perfusion-bot.vercel.app
Repo: https://github.com/ccp-bot/Perfusion-Bot-

## Project Docs (read before starting work)
- docs/ROADMAP.md — the single backlog, by lane; P0 safety/security items come first
- docs/DECISIONS.md — why things are built the way they are
- docs/CHANGELOG.md — what shipped, by week
- docs/IFU-QUEUE.md — IFUs found by the IFU scout, waiting for review and Global Library upload
- docs/US-DEVICE-LIST.md — every US perfusion device by category, checked off as its IFU goes into COR
- docs/SCHEDULED-TASKS.md — the recurring jobs that watch COR, with their prompts
- docs/PROJECT-INSTRUCTIONS.md — standing instructions for the COR project in Claude
- evals/ — test questions built from flagged wrong answers
- Never push to main from a thread or scheduled task: branch + PR (main auto-deploys to production)

## Tech Stack
- Framework: Next.js 16.2 (app router)
- Database: Supabase (pgvector for embeddings, postgres for data)
- AI: Anthropic Claude API (model: claude-sonnet-4-6)
- Embeddings: OpenAI text-embedding-3-small
- Deployment: Vercel (auto-deploys from GitHub on push)

## Project Structure
- app/page.tsx — main chat UI (sidebar, chat, panels, input)
- app/login/page.tsx — login page with COR waving animation
- app/welcome/page.tsx, app/trust/page.tsx — public pages: welcome + live demo, trust page for chiefs
- app/api/chat/route.ts — RAG pipeline (embed question → search Supabase → Claude)
- app/api/logbook/route.ts — logbook/knowledge base CRUD
- app/api/history/route.ts — conversation history CRUD
- app/api/daily-tasks/route.ts — Daily Task Assistant API (GET today's list; POST complete / equipment / undo)
- app/lib/dailyTasks.ts — Daily Task Assistant: due/overdue rules, today's list, mark done, equipment updates
- app/lib/taskAssistant.ts — Daily Task Assistant chat side: screens messages, fast paths, Claude tool calls
- app/lib/todoIntent.ts — "What do I need to do today?" phrase matcher (no imports; used by page.tsx AND the server)
- app/lib/timeOffIntent.ts — strict time-off request matcher for chat (whole message must be a day-off ask with one real
  date, today to 1 year ahead; dates parsed by hand, never new Date(string)). Test: node --experimental-strip-types scripts/test-time-off-intent.mts
- app/components/TaskChecklist.tsx — tap-to-check checklist card shown in chat for "What do I need to do today?"
- app/lib/checklistExport.ts + app/api/daily-tasks/export/route.ts — Excel export of the checklist (exceljs)
- supabase-daily-tasks.sql — tables + UC Davis task list for the Daily Task Assistant (run once in SQL Editor)
- app/lib/supabase.ts — Supabase client
- app/layout.tsx — root layout (dark background #080b12)
- public/ — all images, GIFs, videos, icons
- upload-pdf.mjs — script to upload PDFs to Supabase knowledge base

## Supabase Tables
- documents — RAG knowledge base with pgvector embeddings
- logbook — saved knowledge entries by category (Protocol, Case Note, Equipment, Policy, Logbook)
- conversations — conversation history (auto-saves, 7-day expiry, pinnable)
- daily_tasks — department task list per group (task_code, name, frequency daily/weekly/quarterly, due_rule, weekdays, months)
- task_completions — completion log (task, completed_at, completed_on = Pacific date, done_by_name, logged_by_email)
- equipment_items — equipment per group (location, item, tag, expiration_date, category, updated_by) — the master list
  (daily_tasks.equipment_category links a task to an equipment category)
- equipment_checks — per-item checks (equipment_id, checked_on = Pacific date, checked_at, checked_by_name, logged_by_email;
  unique per item per day; cascades when an item is removed)
- task_last_done — view: latest completion per task
  (these tables have RLS on with no policies — only the server, via SUPABASE_SERVICE_ROLE_KEY, can read/write)

## UI Design
- Color scheme: dark navy #080b12, sidebar #0d1117, red accent #e63946
- Font: SF Pro Display / system-ui
- Computer: slim bar (84px): rotating heart + COR, 5 section icons (Home, Ask, Log, Team, Library; free users have no
  Home), avatar at the bottom. A section icon opens a small menu of its pages next to it (railMenu); Home goes straight.
- Phone: bottom tab bar; every tab with pages (Ask = Chat/History, Log, Team, Library) opens a sheet (tabSheet).
- Profile menu (profileOpen), from the avatar (computer: bottom of the bar; phone: top left): name/email/role (or "Free"),
  free users' "Bring COR to your hospital" card, Hospital (+ Switch if 2+), Manage this hospital (owners/admins:
  Control Center, Admin, Templates), COR business (platform owner: Users, Reports, COR Brain, Global Library),
  About COR (See COR in action [free], Why teams trust COR, Send COR to my chief / Share COR), Privacy, Terms, Log out,
  Delete account. Nothing from the old 200px sidebar was dropped (map: claude.ai doc "COR sidebar plan").
- Slide-out panel (300px): opens next to the bar when a page is picked
- Public business pages: /welcome (live demo with real checked IFU answers; quotes must stay word for word) and
  /trust (for chiefs; every claim must match the app). "Send to my chief" emails link to /trust.
- Input bar: + button, text input with mic inside, round send button

## COR Robot Characters & Assets
- COR-1.PNG — main COR robot (used in chat messages)
- COR-Bot.PNG — COR running (thinking animation)
- COR-Tank.PNG — COR-T tank robot (thinking animation)
- COR-Hovering-GIF.gif — COR-H hovering with transparent background (thinking animation)
- COR.Opener.mp4 — splash screen video
- CORx3Dance.gif — all 3 robots dancing (idle state on empty chat)
- LittleCorWave.gif — COR waving (login page)
- RotatingHeart.gif — rotating heart (sidebar branding)

## Sidebar Icons (all in public/)
- History.icon.png — conversation history
- Logbook.icon.png — personal logbook
- Protocol.icon.png — protocols
- Equipment.Icon.png — equipment
- Policy.Icon.png — policy
- Microphone.icon.png — mic button in input

## Current Features
- Splash screen: COR.Opener.mp4 fullscreen, fades after 5-6 seconds with mute button
- Login page: COR waving GIF on left, login form on right, modern dark design
- Chat interface: dark theme, red accent, message bubbles, COR avatar on responses
- Thinking animation: 3 robots run/fly across screen while waiting for answer
- Idle state: CORx3Dance.gif on empty chat screen
- Left sidebar navigation: History, Logbook, Protocol, Equipment, Policy
- Slide-out panels: each category shows saved entries, History shows conversations
- Conversation history: auto-saves after every response, 7-day expiry, pin to keep forever
- Voice input: Web Speech API mic inside input box, auto-restarts on timeout
- File attachments: + button opens file picker for images/videos
- Save to knowledge base: COR generates summary, user picks category
- RAG pipeline: embed question → search Supabase → Claude responds with context
- Daily Task Assistant (in chat, hospital groups only): "What do I need to do today?" shows a tap-to-check
  checklist card (TaskChecklist.tsx): daily tasks, weekly/quarterly due today, overdue with days late, and
  equipment expiring in 30 days. Tapping a task logs who + when; tapping your own check from today unchecks it.
  Task codes (D-01…) are internal only — staff see names. Tasks with an equipment_category (Check ECMOs → ECMO,
  Check carts → Cart, Check liver set up → Liver) open a dropdown when the name is tapped: each item with its
  expiration (and tag for carts), location (CTICU/PICU/OR carts) and note; tap an item to edit date/tag/note,
  or add/remove — saves to equipment_items (the master list). Item layout: line 1 name + "Tag: 123" (green whenever
  there is a tag; grey "No tag"), line 2 Exp · location · days badge, line 3 note. A CART with no expiration date counts
  as EXPIRED (noDateMeansExpired) in the dropdown, expiring list, chat and Excel — unless it's switched to "Doesn't
  expire" (equipment_items.does_not_expire; e.g. ECMO 1/4" dry, Cell saver): shows grey "No expiration", never expires.
  equipment_items.sort_order = manual order within the dropdown. ECMO (byLocation) shows CTICU / PICU headings, ordered
  by each location's first item; Carts and Liver are one flat list in sort_order. New items go to the end. Equipment tasks show no item-count line.
  Per-item checks (once equipment_checks exists; until then one box per task): each item has its own checkbox with
  "✓ Name · time"; a list task shows a progress RING (circle, never a square — squares are checkboxes): "2/6" amber
  arc → solid green check; the whole row opens the list, with a guide line ("Tap to check each cart" / "3 carts left").
  Item rows: tap anywhere to check; the pencil (own 44px button) edits. Checking the
  last item auto-logs the task (note 'All items checked', logged to that person); unchecking any item removes that
  automatic log. Only the person who checked an item can uncheck it. "checked the carts" in chat checks every item;
  undo / uncheck of that log clears the item checks it made. Excel export gets an "Equipment checks" tab.
  Inventory: equipment_items with category 'Inventory' — things that expire but aren't checked daily. Own collapsible
  "Inventory" section on the card (no-date items first, then soonest; no checkboxes; Where = storage location). Inventory
  with NO expiration date is a red flag (noDateFlag → 'needs-date'): red "No expiration date" (no pill), top of Expiring,
  "Needs date" (red) in Excel — unless switched to "Doesn't expire". Shows in
  Expiring in 30 days, chat can add/look up ("add 4 cardioplegia sets to inventory, exp 1/5/27"), and the Excel export
  lists it as its own area ("Inventory · Perfusion storage", last). No SQL needed — category is free text.
  Only owners/admins (group_members.role, or the platform owner) can ADD or REMOVE equipment — enforced on the server
  (canManageEquipment) for the card, the API and chat; everyone can edit dates, tags and notes. COR is the master; the Excel sheet is import/export only.
  Excel export: card buttons (This month / Last month) or "export checklist" in chat → GET /api/daily-tasks/export
  ?groupId&month=YYYY-MM → workbook: Daily log (✓ who + time, red = missed), Expiration dates, Equipment by area,
  Pump cleaning by quarter, Completion log. iPhone: first tap builds, second tap opens the share sheet (navigator.share
  must run straight from a tap); desktop: one-tap download. Typing still works: "checked the carts" logs who + when. "ECMO 2 oxygenator swapped, tag 5520, exp 6/30/27"
  updates equipment; a pasted equipment list is loaded as new items. "undo" removes your last log.
  Due rules: daily = each day in weekdays; weekly = its day (done earlier that Mon–Sun week counts);
  quarterly = first full Mon–Sun week of Jan/Apr/Jul/Oct (done from the 1st counts). One completion clears a backlog.
  Branch sits in app/api/chat/route.ts before the free-tier check; non-task messages fall through untouched.
  A to-do request (isTodayListRequest: handles "what I need to do today", voice "Core, …", "for the UC team", etc.)
  ALWAYS gets the checklist: page.tsx skips WhatsApp mode and an open case log for it; the server runs it even with
  whatsappMode; if the chat's group isn't loaded yet (or the owner is viewing a hospital without a checklist),
  resolveTaskGroup picks the person's only department that has one; card.groupId tells the card which group to act on.
  The task branch has a 30 s cap; failures/timeouts answer "I couldn't load today's checklist" instead of a RAG answer.
- Answer check (app/lib/answerCheck.ts, end of app/api/chat/route.ts): when an answer gives numbers from the knowledge
  base, the model must add QUOTE: lines copied word-for-word from the retrieved chunks. Code removes them, checks each
  quote is really in a chunk and every number is in a quote; then a second Claude call checks each value sits under the
  same label in the quote. Fail → answer withheld (blockedMessage), quotes shown, Report filed as "COR safety check".
  The response carries sourceQuotes / answerCheck (verified | blocked | unchecked | not_needed); page.tsx shows the
  quotes under the answer. Verifier error → answer shown with "Not double-checked".
- Chat reliability: Anthropic client timeout 100 s + 1 retry (Vercel kills functions at 300 s); a failed or empty
  answer returns "COR couldn't finish that answer just now. Please send your question again." (never a blank bubble
  or "No response"). Semantic retrieval calls match_documents_scoped (supabase-match-documents-scoped.sql): the
  inGroup + team-chat rules run inside SQL and only visible rows are scored — exact search, never an approximate
  (ivfflat/HNSW) index. If that function is missing it falls back to match_documents (60 matches across EVERY
  hospital, filtered in JS — heavy on Disk IO). The keyword pass still reads 100 rows across hospitals and filters
  afterwards; failures log [retrieval].
- Reference library (audit F6, app/lib/referenceLibrary.ts + app/lib/textbookNotes.ts): textbooks (category
  'Textbook') and AmSECT standards ('Standard'), institution_id 'GLOBAL', source_file = short book name with no digits.
  match_reference_library (supabase-match-reference-library.sql) searches them on their own; match_documents_scoped
  leaves them out. The passages NEVER go into COR's main answer: a separate call (in parallel) writes 1-4 cited bullets
  "From the textbooks" (CONCEPTS ONLY: own words, book + edition named, never page numbers; code removes any bullet
  with a number or a formula, also in words; a second call removes any bullet its passage doesn't support, or that
  copies over 10 words). It still gets the reference check, a "Published references..." caveat
  line, and a "Note: the textbooks differ..." line when a compare call finds a conflict; added before SOURCES only
  under a shown (not withheld) answer; otherwise dropped. Rollout: only the platform owner sees the section unless
  Vercel env TEXTBOOK_SECTION=all. /api/document shows a textbook's citation, never its text.
  System prompt: app/lib/chatPrompt.ts. Tests: npx tsx scripts/test-answer-check-textbooks.mts; before/after:
  npx tsx scripts/eval-textbooks.mts (needs .env.local keys incl. SUPABASE_SERVICE_ROLE_KEY; keep results off GitHub).

## Environment Variables (in .env.local and Vercel)
- NEXT_PUBLIC_SUPABASE_URL=https://sqnosvhrvctucmvrogev.supabase.co
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- OPENAI_API_KEY
- ANTHROPIC_API_KEY
- SUPABASE_SERVICE_ROLE_KEY (server only — required for the Daily Task Assistant, usage limits, checklist uploads)
- DEPT_TIMEZONE (optional, default America/Los_Angeles — what "today" means for daily tasks)
- TEXTBOOK_SECTION (optional; 'all' shows the "From the textbooks" section to everyone, otherwise platform owner only)
- NEXT_PUBLIC_IDLE_MINUTES (optional; minutes without use before COR signs the device out; not set = off)
- NEXT_PUBLIC_TWO_STEP (optional; 'required' makes everyone set up two-step sign-in; not set = each person's choice)

## Mobile Apps (Capacitor 8)
- iOS (`ios/`) and Android (`android/`) are Capacitor shells that load https://perfusion-bot.vercel.app (`capacitor.config.ts` → `server.url`), so web pushes reach both apps without a store release
- App ID for both: `com.corperfusion.app`. Android targets API 36 (Google Play's requirement for new apps/updates since Aug 31, 2026)
- Android's WebView ignores blob downloads, `window.open`, the Web Share API and `window.print()`. Inside the Android app, use `app/lib/nativeFile.ts`: `isAndroidApp()`, `shareFileAndroid()` / `shareUrlAndroid()` (share sheet) and `printHtmlAndroid()` / `printPageAndroid()` (native plugin `android/.../CorPrintPlugin.java`). Any new download or print feature needs the same Android branch
- Android Play builds run on GitHub Actions (`.github/workflows/android-play.yml`, manual "Run workflow"); they are signed with the upload key in repo secrets (ANDROID_UPLOAD_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD). Output: .aab for Play Console + .apk for direct testing
- Rebuild the Android app only when the shell changes (icons, permissions, plugins, Capacitor version). Icons and splash come from `public/icon.app.png` and `public/icon.app splash screen .png`
- Play listing assets and text: `store/google-play/`. Account deletion page for Play: /delete-account
- Google Play requires an Organization developer account for health/medical apps (needs a D-U-N-S number)

## Key Development Rules
- API auth: never trust userId / email / role from the request. Use `getCaller(req)` and `getGroupRole(caller, groupId)`
  from app/lib/auth.ts (verifies the Bearer session token; AuthFetch.tsx adds it to every /api/ fetch in the browser).
  Scripts: `Authorization: Bearer <user access token>` or `Bearer <SUPABASE_SERVICE_ROLE_KEY>` (= platform owner)
  All DB access goes through `serverDb` (service role); the browser uses Supabase for sign-in only. After
  supabase-lockdown.sql the anon key can't touch any table, so a new route on the anon client will fail. Plain-link
  downloads use openApiDownload() (app/lib/apiDownload.ts) → a 2-minute ticket; add new download paths to /api/download-ticket.
- Access record (app/lib/accessLog.ts, table access_log from supabase-access-log.sql, page /access-log): every route that
  can hold patient details is exported through audited('<area>', handler). New ones must be too. It stores ids only, never
  names or text, and the server can add rows but not change or delete them.
- Two-step sign-in (app/lib/twoStep.ts, /two-step): getCaller() refuses a session that still owes its code.
- Idle sign-out: app/lib/idle.ts + IdleSignOut.tsx (/chart waits 4x as long). public/sw.js must never store /api/ answers.
  Tests: npx tsx scripts/test-security.mts
- Always provide COMPLETE file replacements, never partial edits
- Import paths for lib/supabase.ts vary by file location — double check
- File naming is case-sensitive on Vercel (e.g. Equipment.Icon.png not equipment.icon.png)
- Voice/mic only works on HTTPS (Vercel), not localhost
- Auto-save history passes finalMessages directly inside sendMessage, not via useEffect
- Push to GitHub triggers auto-deploy on Vercel

## Future Features Roadmap
Moved to docs/ROADMAP.md (single backlog, by lane). Roles: Owner (Clifton) creates groups/institutions with full
control; Admin (group leader) manages the group's shared knowledge; Worker (perfusionist) uses chat and a personal
logbook and reads shared group content.

## Business Context
- Proof of concept for an AI agency business targeting cardiovascular perfusionists
- Future plans: iOS/Android app, image-based cannulation analysis, institution-specific memory, multi-user institutional sales
- Cost: ~$0.01-0.05 per conversation (Anthropic API)