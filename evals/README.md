# COR Evals

Test questions built from flagged wrong answers (Reports), so every fix can be re-checked.

`cases.jsonl` — one JSON object per line:

```json
{"id": "report id", "question": "...", "bad_answer": "...", "whats_wrong": "...", "expected_answer": "...", "source_needed": "document COR should cite", "report_created_at": "..."}
```

Rules:
- No patient identifiers (names, MRNs, dates of birth) — strip them before adding a case.
- Only commit cases while the repo is private.
- Cases come from the weekly Answer-quality review (`docs/SCHEDULED-TASKS.md`, task 3) or are added by hand.
