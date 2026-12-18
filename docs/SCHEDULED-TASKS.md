# COR Scheduled Tasks

Recurring jobs that watch and feed COR. They run as cloud sessions (or as threads inside the COR project) with no
memory of past runs, so every prompt below is complete on its own. To create them inside the COR project, send the
project conversation: **"Set up the scheduled tasks in docs/SCHEDULED-TASKS.md exactly as written."**

Shared IDs (so no task has to guess):
- GitHub repo: `ccp-bot/Perfusion-Bot-` (default branch `main` auto-deploys to production)
- Vercel: project `perfusion-bot`, projectId `prj_LWWyDLgKxKic5AM0B15342FP4fgv`, teamId `team_HN96h4wldP1dA2StXwe1qYn2`
- Live URLs: https://www.cor-perfusion.com and https://perfusion-bot.vercel.app
- Supabase project ref: `sqnosvhrvctucmvrogev`

| # | Name | When (Pacific) | Writes to |
|---|---|---|---|
| 1 | COR · Daily health check | Every day 5:43 am | Report only |
| 2 | COR · Weekly brief | Sundays 7:41 pm | PR on `bot/weekly-brief` (CHANGELOG, ROADMAP ticks) |
| 3 | COR · Answer-quality review | Wednesdays 8:23 pm | PR on `bot/evals` (evals/) — needs Supabase connected |
| 4 | COR · Knowledge and safety watch | 1st of the month 7:17 pm | Report only |
| 5 | COR · IFU scout | Mondays and Thursdays 8:47 pm | PR on `bot/ifu-scout` (docs/IFU-QUEUE.md) |

Cron (CRON_TZ=America/Los_Angeles): 1 `43 5 * * *` · 2 `41 19 * * 0` · 3 `23 20 * * 3` · 4 `17 19 1 * *` · 5 `47 20 * * 1,4`

---

## 1. COR · Daily health check

```
Check the production health of COR, a perfusion AI assistant. Do not change anything: no redeploys, rollbacks,
settings or code.

IDs: Vercel project perfusion-bot, projectId prj_LWWyDLgKxKic5AM0B15342FP4fgv, teamId team_HN96h4wldP1dA2StXwe1qYn2.
Live at https://www.cor-perfusion.com and https://perfusion-bot.vercel.app.

1. With the Vercel connector, get the latest production deployment: state (READY or ERROR) and when it was created.
   List any deployment in the last 24 hours that ended in ERROR.
2. Get runtime errors for the last 24 hours. Note the top clusters with counts and routes, especially /api/chat,
   /api/daily-tasks and /api/upload.
3. Fetch https://www.cor-perfusion.com and confirm it loads.

If everything is fine, reply with one line: "COR healthy — <latest deploy time>, <N> runtime errors in 24h."
If anything is wrong, reply with a short report: what broke, since when, which route, the likely cause from the logs
(say which parts you observed and which you suspect), and one suggested next step for Clifton.
```

## 2. COR · Weekly brief

```
Write the weekly status brief for COR, a perfusion AI assistant. Repo: ccp-bot/Perfusion-Bot- (main auto-deploys to
production, so never push to main). Vercel projectId prj_LWWyDLgKxKic5AM0B15342FP4fgv, teamId
team_HN96h4wldP1dA2StXwe1qYn2.

1. Clone the repo. Read CLAUDE.md, docs/ROADMAP.md and docs/CHANGELOG.md.
2. Gather the last 7 days: commits on main, open pull requests (including bot/* PRs waiting for review), Vercel
   production deployments, and runtime error counts.
3. Write the brief in plain English, under 250 words:
   - Shipped this week
   - Stuck or broken
   - Waiting on Clifton (PRs to review, decisions)
   - Top 3 for next week, taken from ROADMAP.md, P0 items first
4. On branch bot/weekly-brief: if an open PR from that branch exists, check it out and merge main into it; otherwise
   create the branch from main. Add a "Week of <Sunday's date>" section at the top of docs/CHANGELOG.md from this week's
   commits. Tick a ROADMAP.md box only when a commit clearly shows that item shipped. Commit, push the branch, and open
   or update the PR "Weekly brief: week of <date>" with the brief as its description.
5. Reply with the brief and the PR link.
```

## 3. COR · Answer-quality review

```
Review flagged wrong answers from COR, a perfusion AI assistant used in cardiac surgery. Repo: ccp-bot/Perfusion-Bot-
(never push to main). Supabase project ref: sqnosvhrvctucmvrogev. Read only in Supabase: never insert, update or
delete rows.

1. With the Supabase connector, run a read-only query on the reports table for rows with status = 'open'
   (id, question, cor_answer, whats_wrong, suggested_answer, group_id, created_at).
   If the connector can't see project sqnosvhrvctucmvrogev, stop and reply only:
   "Answer-quality review blocked: connect COR's Supabase organization to the Supabase connector."
2. Put anything that could harm a patient first, marked URGENT: wrong doses, flows, pressures, anticoagulation or
   ACT targets, temperatures, cardioplegia, cannula sizing, ECMO settings.
3. Group the rest by topic. For each, name the most likely cause: right document not retrieved, wrong document
   retrieved, conflicting taught rule, missing knowledge, or model reasoning. Check the global rows
   (documents where institution_id = 'GLOBAL') for any rule that could have produced the bad answer.
4. Check whether the repo is private: gh api repos/ccp-bot/Perfusion-Bot- --jq .private
   - If it is NOT private, do not commit any report content. Reply with the review only and say
     "Not committed: repo is public."
   - If it is private: on branch bot/evals (reuse the open PR if there is one, merging main into it first; otherwise
     branch from main) append each new report to evals/cases.jsonl as one JSON line:
     {"id","question","bad_answer","whats_wrong","expected_answer","source_needed","report_created_at"}.
     Skip ids already in the file. Remove patient names, MRNs, dates of birth and any other identifiers first.
     Put suggested taught corrections in the PR description for Clifton to approve; do not write them into COR.
5. Reply with: count of open reports, the URGENT list, the top causes, and the PR link if one was made.
```

## 4. COR · Knowledge and safety watch

```
Monthly knowledge and safety watch for COR, a perfusion AI assistant. Report only: do not change any repo, database
or setting. Repo for reference: ccp-bot/Perfusion-Bot- (read docs/IFU-QUEUE.md and docs/CHANGELOG.md).

Search the web for the past month:
1. FDA recalls, safety communications and letters to healthcare providers on perfusion devices: heart-lung machines,
   centrifugal pumps, oxygenators, heater-coolers, ECMO systems, cannulas, cardioplegia systems, cell salvage,
   ACT and blood gas analyzers. Prefer fda.gov and the manufacturer's own notice.
2. New or revised AmSECT Standards and Guidelines, ELSO guidelines, and STS/SCA/EACTS perfusion-related statements.
3. Important new perfusion or ECMO papers (major trials, consensus statements).

For each item give: what changed, date, the official link, why it matters to a perfusionist, and whether COR needs
an update (a new or revised document for the Global Library, or an IFU to add to the queue).
Put device recalls first, marked URGENT. If there is nothing new, say so in one line.
```

## 5. COR · IFU scout

```
Find official instructions for use (IFUs) for perfusion devices to add to COR, a perfusion AI assistant.
Repo: ccp-bot/Perfusion-Bot- (never push to main; never upload anything to COR).

1. Clone the repo and read docs/IFU-QUEUE.md: its rules, "Our equipment", "Rotation" (Next category) and the Queue.
   Also read docs/US-DEVICE-LIST.md: search first for this category's devices marked ⬜ there.
2. Search this run's category (the "Next category" number) and, every run, each device listed under "Our equipment".
   Use web search and web fetch. Look on manufacturers' own eIFU portals and product pages and on FDA (510(k)/PMA)
   records. Do not use third-party PDF sites as the link.
3. For each IFU not already in the Queue (match manufacturer + model + document number), add a row with status found:
   device, manufacturer, model/catalog number, IFU document number, revision and date, region (US/EU/other), the
   official link, today's date. If the portal needs a sign-in, region choice or lot number, add a row with status
   "login required" and the portal link.
4. For every row marked ingested, check for a newer revision; if there is one, add a row with status "revision found".
5. Aim for 5–15 well-identified rows per run (exact model and document number beat volume).
   Advance "Next category" by one (after 7 comes 1). Add one line to "Scout log":
   date — category — new finds — revisions — blockers.
6. On branch bot/ifu-scout: if an open PR from that branch exists, check it out and merge main into it first;
   otherwise create the branch from main. Commit, push, and open or update the PR "IFU scout: IFUs to review".
7. Reply with: N new, N revisions, N need sign-in, and the PR link.
```
