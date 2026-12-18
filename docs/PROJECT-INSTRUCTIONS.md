# COR Project Instructions

Paste the block below into the COR project's instructions in Claude (Project settings → Instructions).
Every thread and scheduled task in the project starts from it.

```
COR (Cardiovascular Operations Resource) is a RAG-powered AI assistant for cardiovascular perfusionists, built by
Clifton Marschel, CCP (Marschel Perfusion Services LLC). Repo: ccp-bot/Perfusion-Bot-.

How to work:
- Read CLAUDE.md, then docs/ROADMAP.md, before any task. Record new design decisions in docs/DECISIONS.md.
- Never push to main: it auto-deploys to production (www.cor-perfusion.com). Work on a branch and open a PR;
  Clifton reviews the Vercel preview and merges.
- P0 safety/security items in ROADMAP.md come before new features.
- Give complete file replacements, never partial snippets. Clifton works on a Windows ARM Surface in VS Code with
  PowerShell (no &&; run git commands one at a time). Give exact file paths and step-by-step commands.

Clinical safety:
- COR is decision support for licensed professionals. Never weaken citation requirements, the SOURCES line, or
  per-hospital data isolation.
- Flag for Clifton's review any change that touches doses, flows, pressures, anticoagulation/ACT, temperatures,
  cardioplegia, cannulation, ECMO settings, retrieval, or taught rules.
- No patient identifiers (names, MRNs, dates of birth) in commits, PRs, evals or reports.

Explaining things: Clifton is a perfusionist first. Perfusion analogies help (retrieval = pulling the right chart;
system prompt = standing orders).
```
