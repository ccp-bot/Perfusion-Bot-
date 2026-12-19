// Offline tests for the answer check with reference-library (textbook / standard) sources — audit F6, Dec 2026.
// Run: npx tsx scripts/test-answer-check-textbooks.mts   (no network, no keys)
import { precheck, locateQuote, trimTextbookQuote, withoutCitationNumbers, numberTokens, type CheckSource } from '../app/lib/answerCheck'
import { longestCopiedRun, buildReferenceSection, REFERENCE_BOOKS } from '../app/lib/referenceLibrary'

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
}

console.log('Prompt block')
{
  const s = buildReferenceSection([{ id: 1, content: 'ACT text', source_file: HENSLEY, category: 'Textbook' }])
  ok('textbook passage labelled with its citation', s.includes(`[From textbook: ${HENSLEY} | Cite as: Gravlee GP`))
  ok('textbook rules present', s.includes('IN YOUR OWN WORDS') && s.includes('NEVER give page or chapter numbers'))
  const st = buildReferenceSection([{ id: 2, content: 'Standard text', source_file: AMSECT, category: 'Standard' }])
  ok('standards only: no textbook rules', !st.includes('IN YOUR OWN WORDS') && st.includes('[From standard: '))
  ok('no passages: empty block (prompt unchanged)', buildReferenceSection([]) === '')
  ok('no book name contains a digit', REFERENCE_BOOKS.every(b => !/\d/.test(b.name)))
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
