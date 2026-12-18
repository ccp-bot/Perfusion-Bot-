# IFU Queue

Instructions for use (IFUs) for perfusion devices, found by the **IFU scout** scheduled task and waiting to go into
COR's Global Library. This file is the record of what COR has and what it still needs.

## How it works

1. **Scout (twice a week):** searches official manufacturer eIFU portals and FDA records for the next category in the
   rotation below, plus revision checks on everything marked `ingested`. New finds are added as `found`.
2. **You review:** change `found` → `approved` or `rejected` (add a reason in Notes).
3. **You upload:** download the PDF from the official link, upload it in COR → Global Library
   (folder = manufacturer), then mark it `ingested` with the date. Name the file
   `Device model - IFU rev X (YYYY-MM) - Region.pdf`, for example
   `Cardiohelp HLS Set Advanced - IFU rev 2.3 (2025-01) - US.pdf`. COR stamps the folder and file name on every
   chunk, so this name is how it tells one device's IFU from another's and cites the revision. Keep the same file name
   when you upload a newer revision: the old one is archived automatically.
4. **Revisions:** when the scout finds a newer revision of an `ingested` IFU it adds a new row marked `revision found`.
   Replace the old file in the Global Library, then mark the old row `superseded`.

Status values: `found` · `approved` · `rejected` · `ingested` · `revision found` · `superseded` · `login required`

Source rules: ingest only from the manufacturer's own site or eIFU portal (or FDA). Third-party PDF hosts may be old or
altered — log them as `rejected` with the reason "unofficial source". Note the region (US / EU / other): US devices
should use the US IFU.

## Our equipment — scout these first

Fill in the department's devices (model names and catalog numbers help the scout find the exact IFU).

| Device | Manufacturer | Model / catalog # | Where used |
|---|---|---|---|
| Heart-lung machine (Quantum Perfusion System) | Spectrum Medical | Quantum — confirm console model | CPB (UCD) |
| Quantum Workstation | Spectrum Medical | Quantum Workstation | CPB (UCD) |
| Centrifugal pump + disposable | Spectrum Medical | Quantum — confirm pump head / disposable catalog # | CPB (UCD) |
| QV2 (Quantum Ventilation module) | Spectrum Medical | Quantum Ventilation module | CPB (UCD) |
| VitalFlow ECMO console + pump | Medtronic (ex-MC3, FDA K250199 console) | VitalFlow — confirm console / pump catalog # | ECMO (UCD) |
| Cardiohelp ECMO system | Getinge (Maquet) | Cardiohelp-i + HLS Set Advanced | ECMO (UCD) |

## UCD pilot

Before loading the whole list, prove retrieval works on 5 UC Davis devices, one per critical category: heart-lung
machine, oxygenator/reservoir, ECMO console, heater-cooler, cardioplegia system.

1. Fill in those 5 under "Our equipment" and upload their official IFUs with the naming rule above.
2. Write ~20 questions with known answers from those IFUs (max flow, prime volume, rated duration, minimum operating
   level, alarms, heater-cooler cleaning steps) and add them to `evals/`.
3. Ask COR each one. Pass = right number, right device, IFU revision cited. Fix every miss before adding more devices.

## Rotation

**Next category:** 1

1. Heart-lung machines, centrifugal consoles and pumps, heater-coolers
2. Oxygenators, reservoirs, custom tubing packs, arterial filters
3. Cannulas — arterial, venous, femoral, cardioplegia, vents and sumps
4. Cardioplegia delivery, hemoconcentrators / ultrafilters
5. ECMO / ECLS systems and components
6. Monitoring and blood management — in-line blood gas monitoring, ACT analyzers, cell salvage
7. Mechanical circulatory support and organ perfusion (including NRP-related equipment)

Manufacturers to cover: Medtronic, LivaNova, Terumo, Getinge (Maquet), Abbott, Eurosets, Spectrum Medical,
Haemonetics, Fresenius / Xenios, Edwards, Werfen, Nipro, Braile.

## Queue

| Status | Cat | Device | Manufacturer | Model / catalog # | IFU doc # · rev · date | Region | Official link | Found | Notes |
|---|---|---|---|---|---|---|---|---|---|
| ingested | 5 | Cardiohelp-i console | Getinge (Maquet) | Cardiohelp-i | MCP DMS 2183212 v12 · rev 2.3 · 2025-01 | US | [link](https://www.getinge.com/us/products/cardiohelp-system/) | 2026-12-18 | Ingested 2026-12-18. UCD pilot |
| ingested | 5 | HLS Set Advanced | Getinge (Maquet) | HLS Set Advanced 5.0 / 7.0 | MCP DMS 2014678 v6 · rev 3.3 · 2025-01 | US | [link](https://www.getinge.com/us/products/cardiohelp-system/) | 2026-12-18 | Ingested 2026-12-18. Re-upload the .txt from project files (a re-upload was cut off). UCD pilot |
| ingested | 5 | Cardiohelp intra-hospital transport | Getinge (Maquet) | Cardiohelp transport | MCP DMS 2184853 v7 · 2025-01 | US | [link](https://www.getinge.com/us/products/cardiohelp-system/) | 2026-12-18 | Ingested 2026-12-18 |
| ingested | 1 | Heater-Cooler System 3T | LivaNova | 3T (16-xx-xx) | Operating Instructions USA rev 24 · 2025-05 | US | [link](https://www.livanova.com/cardiopulmonary/en-us/heater-cooler) | 2026-12-18 | Ingested 2026-12-18 |
| ingested | 1 | 3T Aerosol Collection Set | LivaNova | 050900100 | CP IFU rev 006 | All | [link](https://www.livanova.com/cardiopulmonary/en-us/heater-cooler) | 2026-12-18 | Ingested 2026-12-18. Mostly pictures + many languages; re-upload the .txt from project files |
| ingested | 7 | CentriMag Circulatory Support System | Abbott | CentriMag | Clinical Reference Manual PL-0318 rev 00 · 2019 | US | [link](https://manuals.eifu.abbott/content/dam/av/manuals-eifu/global/US/en/PL-0318_00.PDF) | 2026-12-18 | Ingested 2026-12-18. Console operating manual and pump IFU not found publicly |
| ingested | 3 | Arterial perfusion cannula | Edwards | Arterial perfusion cannulae | DOC-0154992A · 2020 | US | [link](https://eifu.edwards.com/eifu/5d4dd5ad46e0fb0001c61ac7/DOC-0154992A.pdf) | 2026-12-18 | Ingested 2026-12-18. Re-upload the .txt from project files (better chunking) |
| ingested | 3 | Aortic perfusion cannula | Edwards | Aortic perfusion cannulae | DOC-0154993A · 2020 | US | [link](https://eifu.edwards.com/eifu/5d4dd5ad46e0fb0001c61ac7/DOC-0154993A.pdf) | 2026-12-18 | Ingested 2026-12-18. Re-upload the .txt from project files (better chunking) |
| ingested | 3 | Retrograde coronary sinus cardioplegia catheter | Edwards | Malleable stylet | DOC-0171127A · 2021 | US | [link](https://eifu.edwards.com/eifu/5d4dd5ad46e0fb0001c61ac7/DOC-0171127A.pdf) | 2026-12-18 | Ingested 2026-12-18. Re-upload the .txt from project files (better chunking) |
| found | 7 | Impella heart pumps (CP, 5.5, RP Flex, controller) | Abiomed (J&J MedTech) | Impella | — | US | [link](https://www.abiomed.com/en-us/e-ifu) | 2026-12-18 | Public e-IFU page, but it only works in a browser: download the PDFs and upload them |
| found | 6 | Cell Saver Elite+ | Haemonetics | Cell Saver Elite+ | User manual 130859-US | US | [link](https://hospital.haemonetics.com/cell-salvage/cell-saver-elite-plus) | 2026-12-18 | Old public link is dead after a site move; ask Haemonetics or the rep for the current manual |
| found | 6 | Hemochron Signature Elite | Werfen | Signature Elite | — | US | [link](https://www.werfen.com/na/en/document-library) | 2026-12-18 | Werfen document library only works in a browser; download and upload |
| login required | 1 | Quantum Perfusion System (HLM, centrifugal pump + disposable, QV2 ventilation module, workstation) | Spectrum Medical | Quantum | — | US | — | 2026-12-18 | Not posted publicly. Ask Spectrum rep. UCD |
| login required | 5 | VitalFlow ECMO system | Medtronic | VitalFlow console / pump | — | US | [link](https://manuals.medtronic.com/) | 2026-12-18 | Ask Medtronic rep. UCD |
| login required | 2 | Medtronic perfusion line (Affinity Fusion / Pixie oxygenators, BPX-80, Bio-Console 560, Bio-Medicus and DLP cannulae) | Medtronic | various | — | US | [link](https://manuals.medtronic.com/) | 2026-12-18 | Medtronic's site blocks automated download; ask rep or download from manuals.medtronic.com |
| login required | 2 | Terumo CV line (System 1 HLM, Capiox oxygenators, CDI 500, Sarns cardioplegia) | Terumo Cardiovascular | various | — | US | — | 2026-12-18 | No public US eIFU portal found (EU portal only). Ask Terumo rep |
| login required | 1 | Getinge non-Cardiohelp line (Quadrox-i/iD, HU 35, Rotaflow II, HL 40, VHK reservoirs) | Getinge (Maquet) | various | — | US | — | 2026-12-18 | Getinge's US site only posts the Cardiohelp IFUs; others are international versions. Ask Getinge rep for US IFUs |
| login required | 1 | LivaNova S5 / Essenz HLM, Inspire oxygenators, Revolution pump, Xtra cell saver | LivaNova | various | — | US | — | 2026-12-18 | US pages only post safety info and old COVID-era supplements. Ask LivaNova rep |

## Scout log

One line per run: date — category searched — new finds — revisions found — blockers.
2026-12-18 — first manual sweep (all categories) — 9 ingested, 3 public but browser-only, 6 manufacturer lines need reps — upload API now requires sign-in, so later uploads go through the app
