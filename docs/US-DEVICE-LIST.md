# US Perfusion Device List

Every perfusion device we know is marketed or in common use in the US, by category. This list decides which IFUs go
into COR's Global Library next. `docs/IFU-QUEUE.md` tracks each IFU document; this file tracks the device.

Last full review: 2026-12-18. FDA numbers and IFU availability checked 2026-12-19. FDA numbers are filled in only where we checked the FDA record; "—" means not checked
yet, not "not cleared". Look one up at the [FDA 510(k) database](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm)
or [PMA database](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpma/pma.cfm).

## How to read and update it

**In COR** (first column):

- ✅ **In COR**: the US IFU is in the Global Library (date). Stays on the list, checked off.
- ◐ **Partly**: some of the device's documents are in COR, others are still missing (see Notes).
- ⬜ **Not yet**: no IFU in COR yet.
- ⛔ **Skip**: not sold in the US, discontinued, or investigational. Kept for reference only.

**US IFU** (where to get it):

- **Public**: posted on the manufacturer's own site or eIFU portal; a script can download it.
- **Public (browser)**: posted publicly, but the site blocks scripts. Download it by hand in a browser.
- **Rep**: not posted publicly. Ask the manufacturer's rep or customer service for the current US IFU.
- **Unknown**: not searched yet.

When an IFU is uploaded and its row in `docs/IFU-QUEUE.md` is marked `ingested`, change the device here to ✅ with the
date. Don't delete rows. A device that's discontinued moves to ⛔ with the reason.

## Summary

| Category | Devices listed | ✅ In COR | ◐ Partly | ⬜ Not yet | ⛔ Skip |
|---|---|---|---|---|---|
| Heart-lung machines | 6 | 0 | 0 | 4 | 2 |
| Centrifugal pump heads and consoles | 11 | 1 | 1 | 9 | 0 |
| Oxygenators (bypass) | 11 | 0 | 0 | 11 | 0 |
| ECMO systems and ECMO oxygenators | 13 | 2 | 1 | 8 | 2 |
| LVADs and temporary VADs | 11 | 0 | 1 | 6 | 4 |
| Heater-coolers | 8 | 1 | 0 | 6 | 1 |
| Cannulas | 29 | 2 | 1 | 26 | 0 |

UC Davis equipment is marked **UCD**: those come first (see the UCD pilot in `docs/IFU-QUEUE.md`).

## 1. Heart-lung machines (CPB consoles)

| In COR | Device | Manufacturer | Model | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ⬜ | Quantum Perfusion System | Spectrum Medical | Quantum console, workstation, QV2 ventilation module | Several 510(k)s (see pump and oxygenator rows) | Rep | **UCD.** In queue as login required |
| ⬜ | Advanced Perfusion System 1 ("System 1") | Terumo Cardiovascular | System 1 | K221895 (2023-04-18, control monitor update) | Rep | Terumo ended service-certification classes in Jan 2025 but still services it directly |
| ⬜ | Essenz Perfusion System | LivaNova | Essenz HLM (with Essenz Patient Monitor, In-Line Blood Monitor) | K221373 (2023-03-09); K232291 (2023-08-24, HLM + In-Line Blood Monitor) | Rep | LivaNova's newest HLM |
| ⬜ | S5 Perfusion System | LivaNova | S5 | — | Rep | Large US installed base, still listed by LivaNova |
| ⛔ | S3 Heart-Lung Machine | LivaNova (Sorin/Stöckert) | S3 | — | Rep | Older; still in some hospitals. Add only if a customer uses it |
| ⛔ | HL 40 / HL 20 | Getinge (Maquet) | HL 40, HL 20 | Not US-cleared | — | Never sold in the US (FDA consent decree); Getinge ending production by end of 2025 |

## 2. Centrifugal pump heads and consoles

| In COR | Device | Manufacturer | Model | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ⬜ | Quantum centrifugal pump | Spectrum Medical | CP22NG with integrated sensors (CP22V-NG) | K250326 (2025-06-24) | Rep | **UCD** |
| ⬜ | VitalFlow centrifugal pump, console, motor, hand crank | Medtronic (ex-MC3) | VitalFlow | K250199 (2025-05-20, console) | Rep | **UCD**. ECMO > 6 h, adults |
| ✅ | HLS Set Advanced (pump built in) | Getinge (Maquet) | HLS Set Advanced 5.0 / 7.0 | Part of Cardiohelp System K102726 | Public | In COR 2026-12-18. Cardiohelp disposable |
| ⬜ | Bio-Pump Plus | Medtronic | BPX-80 (adult), BP-50 (pediatric) | — | Public (browser) | Runs on Bio-Console 560. manuals.medtronic.com |
| ⬜ | Bio-Console 560 | Medtronic | 560 + speed controller, TX50 flow probe | K131964 (2013-07-24) | Public (browser) | Console for Bio-Pump; also used for ECMO |
| ⬜ | Affinity CP centrifugal pump | Medtronic | AP40 | K201068 (2020-05-21; first K132712, 2013) | Public (browser) | |
| ⬜ | Capiox centrifugal pump | Terumo Cardiovascular | Capiox SP-series / iCP | — | Rep | Runs on System 1 centrifugal module |
| ⬜ | Revolution centrifugal pump | LivaNova | Revolution | K190650 (2019-08-07) | Rep | Runs on S5 / Essenz / SCP |
| ⬜ | Rotaflow / Rotaflow II | Getinge (Maquet) | RF-32 pump head; Rotaflow II console | K080470 (2008-09-12, RF-32 with Bioline) | Rep | Getinge US site only posts Cardiohelp IFUs |
| ◐ | CentriMag / PediMag | Abbott | CentriMag pump, PediMag pump, 2nd-gen console | P170038 (2019-12-06, VAD up to 30 days); K234118 (2024-01-26, Acute Circulatory Support System) | Public (Abbott eIFU) | Clinical Reference Manual in COR 2026-12-18; console operating manual and pump IFU not found publicly yet |
| ⬜ | DP3 pump head | Fresenius Medical Care (Xenios) | Deltastream DP3 (in Novalung Ultimate Kit) | K232926 (2024-04-15, kit) | Rep | See Novalung under ECMO |

## 3. Oxygenators (cardiopulmonary bypass)

| In COR | Device | Manufacturer | Model | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ⬜ | Quantum Hybrid oxygenator system | Spectrum Medical | Quantum Perfusion Hybrid (oxygenator + integrated filter + reservoir) | K241206 (2024-07-18) | Rep | **UCD** (confirm UCD uses Spectrum's oxygenator) |
| ⬜ | Quantum PureFlow heat exchangers | Spectrum Medical | PureFlow standard / cardioplegia HX | K212657 (2022-05-06), K252541 (2026-03-12) | Rep | Class 2 recall Jul 2026: HX55V-S0W (3/8 high flow) blood-to-glycol leak |
| ⬜ | Affinity Fusion | Medtronic | Affinity Fusion with integrated filter + reservoir | K183490; K203111 (2021-09-16, with Pixie) | Public (browser) | |
| ⬜ | Affinity NT | Medtronic | Affinity NT oxygenator + NT reservoir | K191029 (2019-05-17); K241352 (2024-06-12, 541/541B) | Public (browser) | |
| ⬜ | Affinity Pixie | Medtronic | Pixie oxygenator (pediatric) | K203111 (2021-09-16) | Public (browser) | |
| ⬜ | Capiox FX | Terumo Cardiovascular | FX05, FX15, FX25 (integrated arterial filter) | K071494 (FX15/25); K151791 (2015-11-19, FX15/25 Advance) | Rep | |
| ⬜ | Capiox NX19 | Terumo Cardiovascular | NX19 with/without reservoir | K180950 (2018-06-22) | Rep | |
| ⬜ | Inspire | LivaNova | Inspire 6 / 8, F (filtered), M, Dual | K122844 (8F Dual); K180448 (2018-03-15, 6M/6F M/8M/8F M) | Rep | |
| ⬜ | Inspire Kids / Lilliput | LivaNova | Kids D100/D101, Lilliput 2 | — | Rep | Pediatric / neonatal |
| ⬜ | Quadrox-i | Getinge (Maquet) | Quadrox-i Adult, Small Adult, Pediatric, Neonatal | K112360 (2011); K132829 (2013); K150267 (2015-05-07) | Rep | Getinge posts only international versions |
| ⬜ | Trilly pediatric oxygenator | Eurosets | US5232 with integrated arterial filter | K242503 (2025-11-24) | Unknown | New to the US |

## 4. ECMO systems and ECMO oxygenators

| In COR | Device | Manufacturer | Model | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ✅ | Cardiohelp system | Getinge (Maquet) | Cardiohelp-i console | K102726 (2011-04-04) | Public | **UCD**. In COR 2026-12-18 (also Cardiohelp transport IFU) |
| ✅ | HLS Set Advanced | Getinge (Maquet) | HLS 5.0 / 7.0 | Part of Cardiohelp System K102726 | Public | **UCD**. In COR 2026-12-18 |
| ⬜ | VitalFlow ECMO system | Medtronic (ex-MC3) | VitalFlow console, pump, VitalFlow Set | K250199 (2025-05-20, console); K232767 (2023-10-04, Nautilus VF oxygenator) | Rep | **UCD**. Set includes Nautilus VF oxygenator |
| ⬜ | Nautilus ECMO oxygenator / Smart ECMO module | Medtronic (made by MC3) | Nautilus | K191935 (2020-04-09, Smart ECMO Module) | Rep | |
| ⬜ | Quadrox-iD | Getinge (Maquet) | Quadrox-iD Adult, Pediatric | K112360; K132829; K150267 (Adult) | Rep | Packaging-sterility recalls 2023 |
| ⬜ | Rotaflow II + Quadrox-iD (ECMO use) | Getinge (Maquet) | Rotaflow II | K080470 | Rep | See pumps |
| ⬜ | Bio-Console 560 + Bio-Pump (ECMO use) | Medtronic | 560 | K131964 | Public (browser) | See pumps |
| ◐ | CentriMag ECMO | Abbott | CentriMag + oxygenator | K234118 | Public (Abbott eIFU) | Manual in COR; see pumps |
| ⬜ | AMG PMP oxygenators | Abbott (made by Eurosets) | Adult, Pediatric, Infant + holder | K202206 (2021-04-01, Pediatric); K202510 (2021-12-10, Infant) | Public (Abbott eIFU) | Often paired with CentriMag |
| ⬜ | Novalung ECMO system | Fresenius Medical Care (Xenios) | Portable console, Ultimate Kit (oxygenator + DP3) | K232926 (2024-04-15, kit; 9 days use) | Rep | IFU item numbers 38350277 (console), 8200753 (kit) |
| ⬜ | Breethe OXY-1 | Abiomed (J&J MedTech) | OXY-1 (pump, oxygenator, heater, O2 concentrator in one) | K200109 (2020-10-23) | Public (browser): heartrecovery.com downloads | |
| ⛔ | LifeSPARC | LivaNova | LifeSPARC | — | — | Discontinued end of 2024 (ACS wind-down) |
| ⛔ | Hemolung RAS | LivaNova (ALung) | Hemolung | — | — | Discontinued end of 2024 (ACS wind-down) |

## 5. LVADs and temporary VADs

| In COR | Device | Manufacturer | Model | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ⬜ | HeartMate 3 | Abbott | HeartMate 3 LVAS | P160054 (BTT 2017, destination therapy 2018) | Public (Abbott eIFU; manuals.sjm.com redirects there) | The only durable LVAD sold in the US today |
| ⛔ | HeartMate II | Abbott | HeartMate II | P060040 | Public (Abbott eIFU) | Older; patients still supported. Confirm whether still implanted |
| ⛔ | HVAD | Medtronic | HVAD | P100047 | Public (browser) | Sales stopped June 2021; patients with implants still supported. Worth adding for those patients |
| ⛔ | BrioVAD | BrioHealth | BrioVAD | Investigational (INNOVATE IDE trial) | — | Trial only |
| ⛔ | EVAHEART 2 | Evaheart | EVAHEART 2 | Investigational (COMPETENCE IDE trial) | — | Trial only |
| ◐ | CentriMag (VAD use) | Abbott | CentriMag | P170038 (2019-12-06, up to 30 days) | Public (Abbott eIFU) | See pumps |
| ⬜ | Impella CP | Abiomed (J&J MedTech) | Impella CP with SmartAssist | P140003 (Impella family) | Public (browser) | In queue as found |
| ⬜ | Impella 5.5 | Abiomed (J&J MedTech) | Impella 5.5 with SmartAssist | P140003 (Impella family) | Public (browser) | |
| ⬜ | Impella RP Flex | Abiomed (J&J MedTech) | Impella RP Flex | P170011 (Impella RP, 2017-09-20) | Public (browser) | |
| ⬜ | Automated Impella Controller | Abiomed (J&J MedTech) | AIC | P140003 / P170011 | Public (browser) | |
| ⬜ | TandemHeart / ProtekDuo | LivaNova | TandemHeart pump, ProtekDuo RA-PA cannula | K232480 (2023-10-06, ProtekDuo VV sets) | Rep | Moved into LivaNova cardiopulmonary in 2024; confirm still sold |

## 6. Heater-coolers (bypass and ECMO)

| In COR | Device | Manufacturer | Model | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ✅ | 3T Heater-Cooler | LivaNova | 3T (16-xx-xx) | K191402 (2020-02-25); K220635 (2022-11-16) | Public | In COR 2026-12-18 (Operating Instructions USA rev 24 + aerosol collection set). NTM history: follow the FDA cleaning steps |
| ⬜ | Quantum Heater-Cooler | Spectrum Medical | Quantum HCU + external cold storage charger | K212657 (2022-05-06) | Rep | **UCD** (if UCD uses it with Quantum). Medtronic distributes it outside the US |
| ⬜ | Hemotherm | Cincinnati Sub-Zero (Gentherm) | Hemotherm 400CE, 400MR | K122813 (400CE) | Public (gentherm.com; site blocks scripts) | 400CE Operation Manual 56075 rev O (2022) and Operation & Technical Manual 56418 rev AE (2024) |
| ⬜ | HU 35 heater unit | Getinge (Maquet) | HU 35 | — | Rep | ECMO / Cardiohelp heater |
| ⬜ | Breethe OXY-1 heater (built in) | Abiomed | OXY-1 | 510(k) Oct 2020 | See ECMO | Part of the OXY-1 system |
| ⬜ | Novalung heater | Fresenius Medical Care (Xenios) | — | — | Unknown | Confirm which heater Fresenius ships with Novalung in the US |
| ⬜ | VitalFlow heater | Medtronic | — | — | Rep | Confirm which heater Medtronic pairs with VitalFlow |
| ⛔ | HCU 40 / HCU 20 | Getinge (Maquet) | HCU 40 | K130300 | Rep | Getinge ending production by end of 2025; rare in the US |

## 7. Cannulas

Grouped by manufacturer. Most lines come in many sizes; one IFU usually covers a family.

### Edwards Lifesciences (US IFUs public at eifu.edwards.com)

| In COR | Device | Model / family | FDA | US IFU | Notes |
|---|---|---|---|---|---|
| ✅ | Arterial perfusion cannula | Arterial cannulae (DOC-0154992A) | — | Public | In COR 2026-12-18 |
| ✅ | Aortic perfusion cannula | Aortic cannulae (DOC-0154993A) | — | Public | In COR 2026-12-18 |
| ◐ | Retrograde coronary sinus cardioplegia catheter | Malleable stylet (DOC-0171127A) | — | Public | In COR 2026-12-18; self-inflating / manual-inflating versions still to add |
| ⬜ | EZ Glide aortic cannula | EZ Glide | — | Public | |
| ⬜ | Fem-Flex II femoral arterial / venous | Fem-Flex II | — | Public | |
| ⬜ | OptiSite arterial cannula | OptiSite | — | Public | |
| ⬜ | QuickDraw femoral venous cannula | QuickDraw | — | Public | |
| ⬜ | Thin-Flex venous cannula | Thin-Flex single / dual stage | — | Public | |
| ⬜ | EndoReturn arterial cannula | EndoReturn | — | Public | Minimally invasive |
| ⬜ | EndoVent pulmonary vent | EndoVent | — | Public | |
| ⬜ | ProPlege peripheral retrograde cardioplegia | ProPlege | — | Public | |
| ⬜ | Antegrade cardioplegia / vent catheters | Edwards antegrade line | — | Public | |

### Medtronic (manuals.medtronic.com: public, browser download)

| In COR | Device | Model / family | FDA | US IFU | Notes |
|---|---|---|---|---|---|
| ⬜ | Bio-Medicus femoral arterial / venous (ECMO and CPB) | Bio-Medicus NextGen, Life Support Catheter + introducer | K251831 (2026-01-15, Life Support Catheter) | Public (browser) | Newest ECMO cannula clearance on this list |
| ⬜ | Crescent jugular dual-lumen VV ECMO | Crescent (ex-MC3) | K203409 (2021-05-03); K180151 (2018, first jugular DL) | Rep | |
| ⬜ | DLP arterial cannulae | DLP / EOPA arterial, pediatric arterial | — | Public (browser) | |
| ⬜ | DLP venous cannulae | MC2 / MC2X two-stage, single stage, malleable | — | Public (browser) | |
| ⬜ | DLP cardioplegia catheters | Antegrade, retrograde (manual / auto-inflate), coronary ostial | — | Public (browser) | |
| ⬜ | DLP vents and sumps | LV vent, pericardial sump | — | Public (browser) | |

### LivaNova (rep)

| In COR | Device | Model / family | FDA | US IFU | Notes |
|---|---|---|---|---|---|
| ⬜ | Bi-Flow femoral arterial cannula | Bi-Flow (built-in distal perfusion) | — | Rep | |
| ⬜ | PureFlex cannulae | PureFlex arterial / venous | — | Rep | |
| ⬜ | ProtekDuo RA-PA dual-lumen | ProtekDuo | K232480 (2023-10-06) | Rep | Also listed under VADs |
| ⬜ | TandemHeart transseptal / arterial cannulae | TandemHeart | 510(k) | Rep | |

### Getinge / Maquet (rep; US site posts only Cardiohelp IFUs)

| In COR | Device | Model / family | FDA | US IFU | Notes |
|---|---|---|---|---|---|
| ⬜ | HLS cannulae | HLS femoral arterial / venous | — | Rep | Used with Cardiohelp |
| ⬜ | Avalon Elite bicaval dual-lumen | Avalon Elite (VV ECMO) | — | Rep | |

### Terumo Cardiovascular (rep)

| In COR | Device | Model / family | FDA | US IFU | Notes |
|---|---|---|---|---|---|
| ⬜ | Terumo arterial / venous cannulae | Confirm current US line with rep | — | Rep | |
| ⬜ | Terumo cardioplegia catheters | Sarns cardioplegia line | — | Rep | |

### Others

| In COR | Device | Manufacturer | Model / family | FDA | US IFU | Notes |
|---|---|---|---|---|---|---|
| ⬜ | OriGen dual-lumen VV ECMO cannula | OriGen Biomedical | Neonatal / pediatric DL | — | Unknown | Confirm still sold |
| ⬜ | Abiomed / Impella access sheaths | Abiomed | Impella introducers | P140003 | Public (browser) | Covered by the Impella IFUs |
| ⬜ | Andocor / other niche cannulae | various | — | — | Unknown | Add when a customer names one |

## Next steps

1. **Public now (no rep needed):** the rest of the Edwards cannula line (eifu.edwards.com), HeartMate 3 and HeartMate II,
   AMG PMP, CentriMag console and pump IFUs (Abbott eIFU), Hemotherm 400CE manuals (gentherm.com, download in a
   browser), then the Medtronic and Abiomed lines (download in a browser).
2. **Ask reps:** Spectrum (Quantum, all modules: UCD), Medtronic (VitalFlow, Crescent: UCD), Terumo, LivaNova,
   Getinge (non-Cardiohelp), Fresenius (Novalung).
3. FDA numbers still marked "—" are mostly cannula families, which are cleared under many separate 510(k)s. Fill each
   one in from the IFU or FDA database when that IFU is added.
