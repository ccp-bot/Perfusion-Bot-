# COR Changelog

What shipped, newest first. The weekly brief adds a section each week from the commits on `main`.

## Week of Dec 14, 2026
- Slim sidebar on computer (5 icons with pop-out page menus) and a profile menu from your avatar (hospital, management,
  COR business, log out); phone Ask tab gets Chat/History; free users get "Bring COR to your hospital" in the menu
- Welcome page redone with a live demo of checked IFU answers; new /trust page for chiefs
- Reference library (audit F6): answers can end with a short, checked "From the textbooks" section citing
  Hensley's, the ELSO Red Book, Falter's CPB, On Bypass, Matte and others (concepts in own words, no numbers, book + edition), and AmSECT
  standards; the main answer from hospital documents is unchanged
- New look: neon icons (COR red when selected), menu grouped as Home / Ask / Log / Team / Library, phone tab bar,
  Home dashboard (today's checklist, pinned answers, quick launch), one-pill input bar with Teach COR in the + menu,
  free users see Team/Library/Charting locked with "Bring COR to your hospital"; robots now smooth-edged WebP
- Security: owner/admin API routes (uploads, Global Library, taught rules, reports, groups, checklists, chat, daily
  tasks) now verify the signed-in session on the server instead of trusting an email or role sent by the app
- Security: every remaining route (history, logbook, notes, cases, profile, schedule, inventory, exports…) checks the
  signed-in user; all database access moved to the server key, ready for the RLS lock-down (supabase-lockdown.sql)
- Answer check (Safety check 1): numbers from documents must be quoted word-for-word and are double-checked against
  the quote's labels; unclear answers are withheld and auto-reported; the source lines show under each answer
- "What do I need to do today" always shows the checklist (more phrasings, WhatsApp mode, group not loaded yet)
- Clear retry message instead of a blank or "No response" answer; Anthropic call timeout + one retry
- Wider document search (60 semantic / 100 keyword candidates before the hospital filter)
- Android app for Google Play: Capacitor shell, signing workflow, listing text and screenshots, account deletion page
- Account deletion verifies the session token on the server
- Checklist: per-item checkboxes for ECMOs, carts and liver set-up; progress ring; Equipment checks tab in Excel
- Inventory list with expiration tracking; items with no date flagged "Needs date"
- Equipment: ECMO location headings, manual order, "Doesn't expire" switch, green tags
- New site icons; Terms updated for Android and in-app deletion

## Week of Dec 7, 2026
- Daily Task Assistant: today's checklist in chat, task logging, equipment expirations
- Tap-to-check checklist card with task names instead of codes
- Equipment dropdowns for ECMOs, carts, liver set-up (location, note, tag)
- Excel export of the daily log and equipment
- Only owners/admins add or remove equipment

## July 2026
- WhatsApp chat mode (owner-only, separate brain) and WhatsApp in/out times export
- Global Library: owner uploads IFUs/reference docs as platform-wide knowledge
- COR Control Center dashboard; public landing page `/welcome` with lead capture
- Fixed two cross-institution data leaks in retrieval
- Chat case logging ("I have a case"), answer-format templates, "Teach [institution]" from Reports
- Citations: mandatory SOURCES line, clickable source and file chips, in-app document viewer
- App Store medical-app compliance: third-party AI disclosure and consent
- PDF uploads fixed (switched to `unpdf`)

## June 2026
- Three-tier teaching (personal / company / global), "Something's wrong" reports, COR Brain
- Protocol-first hybrid retrieval; taught rules always applied
- Logbook folders, drag-and-drop, ABCP export choice; workplace profiles synced to the account
- Stopped hardcoding keys in `upload-pdf.mjs`

## March–May 2026
- First build: RAG chat, splash screen, login, sidebar panels, history with auto-save and pinning,
  voice input, knowledge-base uploads
- iOS app: Capacitor wrapper, privacy and terms pages (May 14)
