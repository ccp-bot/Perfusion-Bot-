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
| | | | |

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

## Scout log

One line per run: date — category searched — new finds — revisions found — blockers.
