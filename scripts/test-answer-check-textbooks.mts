// Offline tests for the answer check with reference-library (textbook / standard) sources — audit F6, Dec 2026.
// Run: npx tsx scripts/test-answer-check-textbooks.mts   (no network, no keys)
import { precheck, locateQuote, looksGarbled, answerUnits, referenceClaims, trimTextbookQuote, withoutCitationNumbers, numberTokens, type CheckSource } from '../app/lib/answerCheck'
import { COPY_RUN_LIMIT, longestCopiedRun, withoutShortQuotations, REFERENCE_BOOKS } from '../app/lib/referenceLibrary'
import { appendTextbookNotes, keepConceptBullets, bulletHasValue, isWarningBullet, bookOfBullet, firstJsonArray, termsMissingFromPassage } from '../app/lib/textbookNotes'

let pass = 0, fail = 0
function ok(name: string, cond: boolean, info?: unknown) {
  if (cond) { pass++; console.log(`  ok   ${name}`) } else { fail++; console.log(`  FAIL ${name}`, info ?? '') }
}

const HENSLEY = "Hensley's Practical Approach to Cardiothoracic Anesthesia, sixth edition"
const ELSO = 'ELSO Red Book (Extracorporeal Life Support), sixth edition'
const AMSECT = 'AmSECT Standards and Guidelines for Perfusion Practice'
const PROTOCOL = 'UCD Adult CPB Protocol.pdf'
const hensley: CheckSource = { name: HENSLEY, kind: 'textbook', content:
  'Before initiating CPB, an ACT of greater than 480 seconds is generally considered adequate for bypass. Additional heparin is given if the ACT falls below this value.\n\nThe oxygenator require- ments depend on the patient size. Arterial PO 2 is kept between 150 and 250 mm Hg during bypass.' }
const elso: CheckSource = { name: ELSO, kind: 'textbook', content:
  'Sweep gas flow controls CO2 removal. In adults, initial sweep flow is usually set equal to blood flow and adjusted to the PaCO2. Flow column 2 4 L/min appears in the table.' }
const amsect: CheckSource = { name: AMSECT, kind: 'standard', content:
  'Standard 6.1: The perfusionist shall monitor anticoagulation using ACT or heparin concentration at intervals defined by institutional protocol.' }
const protocol: CheckSource = { name: PROTOCOL, kind: 'document', content: 'Heparin 400 units/kg. Target ACT > 480 s before going on bypass.' }

console.log('Quotes from PDF text')
ok('exact textbook quote found', locateQuote('an ACT of greater than 480 seconds is generally considered adequate for bypass', [hensley]) === HENSLEY)
ok('line-break hyphen joined ("require- ments")', locateQuote('The oxygenator requirements depend on the patient size.', [hensley]) === HENSLEY)
ok('stray space inside a word in a textbook ("PO 2")', locateQuote('Arterial PO2 is kept between 150 and 250 mm Hg during bypass.', [hensley]) === HENSLEY)
ok('two numbers are never glued together ("2 4" is not "24")', locateQuote('Flow column 24 L/min appears in the table.', [elso]) === null)
ok('a changed number still fails', locateQuote('an ACT of greater than 400 seconds is generally considered adequate for bypass', [hensley]) === null)
ok('hospital document: no space-dropping fallback', locateQuote('Target ACT >480 s', [{ ...protocol, content: 'Target ACT > 4 80 s' }]) === null)

console.log('Citation numbers')
ok('"6th ed." and "(2018)" are not clinical numbers', numberTokens(withoutCitationNumbers("Hensley's (6th ed.) and the ELSO Red Book (2022) say 480 s")).join(',') === '480')
ok('"chapter 12" is not a clinical number', numberTokens(withoutCitationNumbers('chapter 12 of the book gives 3.2 L/min')).join(',') === '3.2')

ok('chemical formulas are not values (MgSO4, NaHCO3, PaCO2, SvO2, O2)', numberTokens(withoutCitationNumbers('2 g MgSO4, 13 mEq NaHCO3, PaCO2 40, SvO2 above 65, O2 sat')).join(',') === '2,13,40,65')
ok('"q4h" and "x2" keep their numbers', numberTokens(withoutCitationNumbers('give q4h x2')).join(',') === '4,2')
ok('step labels are not values', numberTokens(withoutCitationNumbers('Step 1 give 600 IU/kg. Step 2 FFP')).join(',') === '600')
console.log('Precheck on paraphrased textbook answers')
const docNames = [HENSLEY, ELSO, AMSECT]
const sources = [hensley, elso, amsect]
{
  const body = `Hensley's (6th ed.) explains that the ACT should be above **480 seconds** before you go on bypass, and you give more heparin if it drops below that.\n\nSOURCES: ${HENSLEY}`
  const r = precheck({ body, quotes: ['an ACT of greater than 480 seconds is generally considered adequate for bypass'], question: 'what ACT before bypass?', sources, docNames })
  ok('paraphrase + one-sentence quote passes the code check', r.needed && r.problems.length === 0, r.problems)
}
{
  const body = `Hensley's (6th ed.) explains that the ACT should be above 480 seconds before bypass.\n\nSOURCES: ${HENSLEY}`
  const r = precheck({ body, quotes: [], question: 'what ACT before bypass?', sources, docNames })
  ok('textbook number with no QUOTE is still blocked', r.needed && r.problems.length > 0)
}
{
  const body = `I don't have an institutional protocol saved for this. Hensley's (6th ed.) says to keep the ACT above 480 seconds.\n\nSOURCES: ${HENSLEY}`
  const r = precheck({ body, quotes: [], question: 'what ACT before bypass?', sources, docNames })
  ok('"no institutional protocol" opening does NOT skip the check when a book is cited', r.needed && r.problems.length > 0)
}
{
  const body = `I don't have an institutional protocol saved for this — here's general guidance: most teams aim for an ACT above 480 seconds.\n\nSOURCES: General perfusion practice`
  const r = precheck({ body, quotes: [], question: 'what ACT before bypass?', sources, docNames })
  ok('general-knowledge answer (no book cited) is unchanged: not checked', !r.needed)
}
{
  const body = `Hensley's (6th ed.) describes the ACT target as above 480 seconds; the ELSO Red Book (6th ed.) sets sweep equal to blood flow at the start.\n\nSOURCES: ${HENSLEY} | ${ELSO}`
  const r = precheck({ body, quotes: ['an ACT of greater than 480 seconds is generally considered adequate for bypass'], question: 'ACT and sweep?', sources, docNames })
  ok('edition numbers in the body never need a quote', r.needed && r.problems.length === 0, r.problems)
}
{
  const body = `Per the ${PROTOCOL}, heparin is **400 units/kg** with a target ACT above 480 s.\n\nSOURCES: ${PROTOCOL}`
  const r = precheck({ body, quotes: ['Heparin 400 units/kg. Target ACT > 480 s before going on bypass.'], question: 'heparin dose?', sources: [protocol], docNames: [PROTOCOL] })
  ok('hospital protocol answer works as before', r.needed && r.problems.length === 0, r.problems)
}

console.log('Sentence-level check (cases from the Dec 19 before/after run)')
const FALTER = 'Cardiopulmonary Bypass (Falter, Perrino and Baker), second edition'
const MATTE = 'Perfusion for Congenital Heart Surgery (Matte)'
const GUIDE = 'Cannulation Guide.docx.pdf'
const falter: CheckSource = { name: FALTER, kind: 'textbook', content: 'True heparin resistance is failure to reach the target ACT despite heparin doses up to 600 IU/kg. ACT should be measured every 20-30 minutes during CPB.' }
const matte: CheckSource = { name: MATTE, kind: 'textbook', content: 'Weight 22-30 kg: SVC 16 Fr, IVC 20 Fr DLP angled metal tip.' }
const guide: CheckSource = { name: GUIDE, kind: 'document', content: 'Weight 9-13 kg: arterial 12 Fr. Over 20 kg use the BSA chart.' }
{
  // #15: the only numbers sit after "To supplement (general practice):" but are credited to Falter. Used to skip the check.
  const body = `Per the AmSECT standards, ACT is the required test.\n\nTo supplement (general practice): Falter, Perrino and Baker (2nd ed.) note that ACT is checked every 20-30 minutes during CPB.\n\nSOURCES: ${FALTER}`
  const r = precheck({ body, quotes: [], question: 'What does AmSECT say about anticoagulation?', sources: [falter], docNames: [FALTER] })
  ok('#15: numbers credited to a book after "To supplement" are checked', r.needed && r.problems.length > 0 && r.referenceOnly, r)
  const r2 = precheck({ body, quotes: ['ACT should be measured every 20-30 minutes during CPB.'], question: 'What does AmSECT say about anticoagulation?', sources: [falter], docNames: [FALTER] })
  ok('#15: ...and pass with the book sentence quoted', r2.needed && r2.problems.length === 0, r2.problems)
}
{
  // #2: opening "...here's general guidance:" used to cut off the whole answer, hiding the guide's and Matte's numbers.
  const body = `I don't have a saved protocol for pediatric MVR cannulation, but here's solid general guidance:\n- Per the cannulation guide in your knowledge base, 9-13 kg takes a 12 Fr arterial cannula.\n- Perfusion for Congenital Heart Surgery (Matte) recommends for 22-30 kg: SVC 16 Fr / IVC 20 Fr.\n\nSOURCES: ${GUIDE} | ${MATTE}`
  const r = precheck({ body, quotes: [], question: '25 kg kid MVR cannulation?', sources: [guide, matte], docNames: [GUIDE, MATTE] })
  ok('#2: hospital guide numbers after "general guidance:" are checked', r.needed && r.problems.some(p => p.includes('your documents')) && !r.referenceOnly, r.problems)
  const r2 = precheck({ body, quotes: ['Weight 9-13 kg: arterial 12 Fr.', 'Weight 22-30 kg: SVC 16 Fr, IVC 20 Fr DLP angled metal tip.'], question: '25 kg kid MVR cannulation?', sources: [guide, matte], docNames: [GUIDE, MATTE] })
  ok('#2: ...and pass with both quoted', r2.needed && r2.problems.length === 0, r2.problems)
}
{
  // #14: "Step 1/2/3" are labels; general bullets that name no book are general practice; Falter's 600 IU/kg is quoted.
  const body = `Confirm the problem first\n- Target for initiating CPB is typically ACT >= 480 s (some centers use 400 s)\nStep 1 — Give more heparin\n- As Falter, Perrino & Baker (2nd ed.) note, failure to reach target ACT with doses up to 600 IU/kg defines true resistance.\nStep 2 — FFP (2-4 units) if AT III is low\n\nSOURCES: ${FALTER}`
  const r = precheck({ body, quotes: ['True heparin resistance is failure to reach the target ACT despite heparin doses up to 600 IU/kg.'], question: 'heparin resistance?', sources: [falter], docNames: [FALTER] })
  ok('#14: once a book is cited, unquoted numbers before "To supplement" are caught (repairable; step labels not counted)', r.referenceOnly && r.problems.join(' ').includes('480') && !/: .*\b1\b/.test(r.problems.join(' ')), r.problems)
  const moved = `Step 1 — Give more heparin\n- As Falter, Perrino & Baker (2nd ed.) note, failure to reach target ACT with doses up to 600 IU/kg defines true resistance.\n\nTo supplement (general practice):\n- Target ACT >= 480 s (some centers use 400 s); FFP 2-4 units if AT III is low\n\nSOURCES: ${FALTER}`
  const r3 = precheck({ body: moved, quotes: ['True heparin resistance is failure to reach the target ACT despite heparin doses up to 600 IU/kg.'], question: 'heparin resistance?', sources: [falter], docNames: [FALTER] })
  ok('#14: ...and pass once general numbers sit under "To supplement"', r3.needed && r3.problems.length === 0, r3.problems)
  const sourcesOnly = 'DO2i should stay above 270 mL/min/m2 on bypass.\n\nSOURCES: ' + FALTER
  const r4 = precheck({ body: sourcesOnly, quotes: [], question: 'DO2 target', sources: [falter], docNames: [FALTER] })
  ok('#8: a book only on the SOURCES line still makes its numbers checked', r4.needed && r4.problems.length > 0 && r4.referenceOnly, r4)
  const r2 = precheck({ body, quotes: [], question: 'heparin resistance?', sources: [falter], docNames: [FALTER] })
  ok('#14: ...but the book sentence without a quote is caught (reference-only, repairable)', r2.problems.length > 0 && r2.referenceOnly, r2)
}
{
  // A sentence that names a book and ends with ":" covers the formula lines under it.
  const body = `Falter et al. (2nd ed.) give this formula:\nHct = (TBV x 0.4) / (TBV + 1200)\n\nSOURCES: ${FALTER}`
  const r = precheck({ body, quotes: [], question: 'neonatal prime Hct', sources: [falter], docNames: [FALTER] })
  ok('formula under a "Book says:" line is checked', r.needed && r.problems.length > 0, r)
}
{
  // Before/after equivalence: no reference passages retrieved -> the original hospital check (incident answer still blocked).
  const body = 'Per the Cannulation Guide, a 1.62 BSA patient needs a 20 Fr femoral arterial cannula.\n\nSOURCES: Cannulation Guide'
  const r = precheck({ body, quotes: [], question: '1.62 bsa what fem cannulas do i need', sources: [guide], docNames: [GUIDE] })
  ok('hospital-only answer without quotes still blocked (not repairable)', r.needed && r.problems.length > 0 && !r.referenceOnly, r)
}

{
  // #13: a formula credited to a book needs that book's formula quoted, even with no digits.
  const ONB = 'On Bypass: Advanced Perfusion Techniques'
  const onb: CheckSource = { name: ONB, kind: 'textbook', content: 'V b1 00d = [ Hct d x (V p + V c) ] hernatrocit on CPR' }
  const body = `From On Bypass (Mongero & Beck), the prime blood calculation is: V_blood = [Hct_desired x (V_prime + V_circuit)] / Hct_blood\n\nSOURCES: ${ONB}`
  const r = precheck({ body, quotes: [], question: 'neonatal prime', sources: [onb], docNames: [ONB] })
  ok('#13: formula credited to a book without a quote is caught', r.needed && r.problems.some(p => p.includes('formula')) && r.referenceOnly, r)
}

{
  const garbled = 'V b1 00d = volume of blood needed in prime Hct , = desir ed hernatrocit on CPR Hct., = patient hematocrit prior to CPB'
  ok('garbled scan detected', looksGarbled(garbled))
  for (const q of ['DO2i = CI x CaO2 x 10', 'Maintain > 270 mL/min/m2', 'VCO2i < 60 mL/min/m2', 'DO2i/VCO2i Target ratio > 5.0', 'a DO2i/VCO2i less than 5.3 was a predictor of postoperative AKI'])
    ok(`good Falter quote not garbled: "${q}"`, !looksGarbled(q))
  ok('GDP terms are not garbled', !looksGarbled('DO2i > 270 mL/min/m2 and VCO2i < 60 mL/min/m2, DO2i/VCO2i ratio > 5'))
  ok('normal clinical text not garbled', !looksGarbled('Initial blood flow: 80-100 mL/kg/min or 3-5 L/min, sweep 25% of blood flow, 18Fr, 2nd ed., PaCO2 40, MgSO4 2 g, q4h'))
  const ONB = 'On Bypass: Advanced Perfusion Techniques'
  const onb: CheckSource = { name: ONB, kind: 'textbook', content: 'Chapter 2 / Pediatric Perfusion Techniques [HCld X(Vpl + Vel) ]- [HCl pl XV p , ] HCl blood ' + garbled }
  const body = `The On Bypass textbook also gives a blood-needed formula:\n\nV_blood = [Hct_desired x (Vpl + V_circuit)] - [Hct_patient x Vpl] / Hct_blood\n\nSOURCES: ${ONB}`
  const r = precheck({ body, quotes: [garbled.slice(0, 60)], question: 'neonatal prime', sources: [onb], docNames: [ONB] })
  ok('#13 run 3: garbled quote is not evidence; formula after a blank line is caught', r.needed && r.problems.length > 0 && r.referenceOnly, r)
}

{
  // Run 4: a formula credited to On Bypass passed because Falter's quoted formula satisfied "any book formula".
  const ONB = 'On Bypass: Advanced Perfusion Techniques'
  const onb: CheckSource = { name: ONB, kind: 'textbook', content: 'The optimal hematocrit will vary from case to case.' }
  const fal: CheckSource = { name: FALTER, kind: 'textbook', content: 'Hct post-dilution = (TBV x predilution Hct) / (TBV + PV + CV)' }
  const body = `From On Bypass, the blood needed: Hct_blood x V_blood = [Hct_desired x (V_prime + V_circuit)] - [Hct_patient x V_patient]\n\nSOURCES: ${ONB} | ${FALTER}`
  const r = precheck({ body, quotes: ['Hct post-dilution = (TBV x predilution Hct) / (TBV + PV + CV)'], question: 'neonatal prime', sources: [onb, fal], docNames: [ONB, FALTER] })
  ok('run 4: a formula credited to one book needs THAT book\'s formula quoted', r.problems.some(p => p.includes('credited to On Bypass')), r.problems)
}

console.log('Showing textbook quotes')
{
  const long = 'Sweep gas flow controls CO2 removal. In adults, initial sweep flow is usually set equal to blood flow and adjusted to the PaCO2. Oxygenation depends on blood flow. Recirculation lowers efficiency.'
  const t = trimTextbookQuote(long, ['2'])
  ok('long textbook quote trimmed to the sentence(s) with the number', t.split(' ... ').length <= 2 && t.includes('CO2') && !t.includes('Recirculation'), t)
  ok('short textbook quote left as is', trimTextbookQuote('an ACT of greater than 480 seconds is adequate.', ['480']) === 'an ACT of greater than 480 seconds is adequate.')
}

console.log('Copy detection')
{
  const copied = longestCopiedRun('Before initiating CPB, an ACT of greater than 480 seconds is generally considered adequate for bypass. Additional heparin is given if the ACT falls below this value.', [hensley])
  ok('copied textbook passage is measured', copied.words >= 25 && copied.doc === HENSLEY, copied)
  const own = longestCopiedRun("Hensley's explains that you want the ACT above 480 seconds before going on bypass, and to top up heparin if it drops.", [hensley])
  ok('own-words paraphrase stays short', own.words < 10, own)
  const sixteen = longestCopiedRun("Hensley's says that before initiating CPB, an ACT of greater than 480 seconds is generally considered adequate.", [hensley])
  ok('an 11+ word copy is over the limit', sixteen.words > COPY_RUN_LIMIT, sixteen)
  const marked = longestCopiedRun(withoutShortQuotations('Hensley\'s puts it plainly: \u201can ACT of greater than 480 seconds is generally considered adequate for bypass.\u201d'), [hensley])
  ok('a short quote in quotation marks is not copying', marked.words <= COPY_RUN_LIMIT, marked)
}

console.log('Textbook section')
{
  const notes = { bullets: "- Hensley's (6th ed.) notes the ACT should exceed 480 seconds before bypass.", books: [HENSLEY], check: { status: 'verified' as const, quotes: [], problems: [] } }
  const out = appendTextbookNotes('Per the UCD protocol, heparin 400 units/kg.\n\nSOURCES: UCD Protocol.pdf', notes)
  ok('section goes before SOURCES, books added to SOURCES', out.includes('**From the textbooks:**') && out.indexOf('From the textbooks') < out.indexOf('SOURCES:') && /SOURCES: UCD Protocol\.pdf \| Hensley/.test(out), out)
  const noSrc = appendTextbookNotes('Plain answer.', notes)
  ok('answer without SOURCES gets one', /SOURCES: Hensley/.test(noSrc))
  const caveat = appendTextbookNotes('Answer.\n\nSOURCES: X.pdf', notes, '**Note:** the textbooks differ from the answer above on target ACT. Check your hospital\'s protocol.')
  ok('caveat and differ line go in the section, before SOURCES', caveat.includes("protocol comes first") && caveat.indexOf('**Note:**') < caveat.indexOf('SOURCES:'), caveat)
  ok('"Standard 8.1" is not a value', numberTokens(withoutCitationNumbers('AmSECT Standard 8.1 and Guideline 8.2 require ACT monitoring')).length === 0)
  ok('no book name contains a digit', REFERENCE_BOOKS.every(b => !/\d/.test(b.name)))
}

console.log('Everyday words are not document names')
{
  const NO = 'UCD NO for the oxygenator guideline.pdf'
  const r = precheck({ body: 'DO2 depends on flow and oxygen content.\n\nTo supplement (general practice):\n- Ensure adequate SaO2 from the oxygenator (target > 99%).\n\nSOURCES: General perfusion practice', quotes: [], question: 'How do you calculate DO2?', sources: [{ name: NO, kind: 'document', content: 'Nitric oxide is blended into the sweep gas.' }], docNames: [NO] })
  ok('"from the oxygenator" does not make a general line a hospital claim', r.problems.length === 0, r)
}

console.log('Concepts only')
{
  ok('a number is a value', bulletHasValue("- Matte's notes that the prime Hct should be in the mid 20s or 25%."))
  ok('a formula in words is a value', bulletHasValue("- On Bypass gives the prime Hct as the patient Hct times blood volume divided by the total volume."))
  ok('an edition is not a value', !bulletHasValue("- Hensley's (6th ed.) explains why air enters the arterial line and why the head-down position is used."))
  ok('numbers in words are values', ['- ELSO notes flow is five times the sweep.', '- Falter says a fifth of patients.', '- a two-to-one ratio per the Red Book.', '- Hensley says the dose is doubled.'].every(bulletHasValue))
  ok('plain counts are not values', !['- ELSO describes a double-lumen cannula.', "- Hensley's lists four treatment options.", '- The two books disagree on positioning.', '- Matte describes the venous manifold.'].some(bulletHasValue))
  ok('warning bullets are recognised', isWarningBullet("- Falter's notes steep Trendelenburg is no longer recommended.") && !isWarningBullet("- Hensley's explains how air enters the circuit."))
  const AM = 'AmSECT Standards and Guidelines for Perfusion Practice', PEDS = 'AmSECT Standards and Guidelines for Pediatric and Congenital Perfusion Practice'
  ok('a pediatric AmSECT bullet is credited to the pediatric standard, not the adult one', bookOfBullet('- The AmSECT pediatric standards say monitoring may include anti-Xa.', [AM, PEDS]) === PEDS)
  const FALTER_N = 'Cardiopulmonary Bypass (Falter, Perrino and Baker), second edition'
  ok('the book named first gets the bullet', bookOfBullet("- Falter's warns that steep Trendelenburg is no longer recommended, unlike Hensley's.", [HENSLEY, FALTER_N]) === FALTER_N)
  ok('"Cardiopulmonary Bypass (2nd ed.)" is Falter', bookOfBullet('- Cardiopulmonary Bypass (2nd ed.) explains air entry.', [HENSLEY, FALTER_N]) === FALTER_N)
  ok('"different" is not a warning', !isWarningBullet("- Hensley's describes different cannula types."))
  ok('a formula mentioned by name is not a value', !bulletHasValue('- ELSO describes the recirculation fraction formula for VV ECMO.'))
  ok('a solution the passage never names is caught', termsMissingFromPassage("- Hensley's notes del Nido is often given as one shot.", 'is often one shot with a large induction dose lasting a long time').join() === 'del nido')
  ok('AT3 / ATIII / antithrombin are one name', termsMissingFromPassage("- Falter's notes antithrombin deficiency.", 'ATIII deficiency is the usual cause').length === 0)
  ok('a solution the passage names passes', termsMissingFromPassage("- Hensley's notes del Nido is often given as one shot.", 'del Nido cardioplegia is often one shot').length === 0)
  ok('"equal volumes" is not a formula', !bulletHasValue("- Matte's describes removing and replacing equal volumes during rewarming."))
  ok('"about two hours" is a value', bulletHasValue("- Hensley's says one dose lasts about two hours."))
  ok('"2-site" is a name, not a value', numberTokens(withoutCitationNumbers('Per the 2-site ECMO cannulation chart, use femoral access.')).length === 0)
  ok('first JSON array is read even with text after it', JSON.stringify(firstJsonArray('Here: [{"n":1,"ok":true}] and [x]')) === '[{"n":1,"ok":true}]')
  ok('"one of the risks" and "second edition" are not values', !bulletHasValue("- Hensley's, second edition, says air entry is one of the risks."))
  ok('PaCO2 and a standard number are not values', !bulletHasValue('- The AmSECT Standard 8.1 asks for PaCO2 monitoring during CPB.'))
  const raw = "- Hensley's (6th ed.) explains the mechanism.\n- Matte's gives SVC 16 Fr and IVC 20 Fr for this weight.\nQUOTE: SVC 16 Fr\n- Falter's lists the risks of\n  rapid rewarming.\nSOURCES: A | B"
  const k = keepConceptBullets(raw)
  ok('value bullet and QUOTE removed, others kept and joined', k.dropped === 1 && !k.text.includes('16') && !k.text.includes('QUOTE') && k.text.includes('risks of rapid rewarming') && k.text.includes('SOURCES: A | B'), k)
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
