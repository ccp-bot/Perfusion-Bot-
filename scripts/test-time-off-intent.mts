// @ts-nocheck — run by Node directly (type stripping), not part of the app build
// Checks time-off detection (app/lib/timeOffIntent.ts) against real time-off asks and clinical questions.
// Run: node --experimental-strip-types scripts/test-time-off-intent.mts
import { parseTimeOffRequest, isValidTimeOffDate } from '../app/lib/timeOffIntent.ts'

const NOW = new Date(2026, 11, 19, 11, 0) // Sat Dec 19 2026, 11 AM local

// [message, expected YYYY-MM-DD]
const SHOULD_MATCH: [string, string][] = [
  ['I need Friday off', '2026-12-25'],
  ['request off April 15', '2027-04-15'],
  ['Request off 4/15', '2027-04-15'],
  ['Can I take tomorrow off?', '2026-12-20'],
  ['can i have the day off on monday', '2026-12-21'],
  ['I need a day off on Jan 8', '2027-01-08'],
  ["I'd like to request time off for 1/15/2027", '2027-01-15'],
  ['I want next Tuesday off', '2026-12-22'],
  ['Hey COR, I need off Wednesday please', '2026-12-23'],
  ['can I get december 31 off', '2026-12-31'],
  ['PTO request for 2/14', '2027-02-14'],
  ['time off request: March 3rd', '2027-03-03'],
  ['I need to take PTO on Friday', '2026-12-25'],
  ['take Friday off', '2026-12-25'],
  ['Could I please have Jan. 2 off?', '2027-01-02'],
  ['I would like Thursday off', '2026-12-24'],
  ['request a vacation day on the 5th of February', '2027-02-05'],
  ['put me down as off on 1/4', '2027-01-04'],
  ['I need today off', '2026-12-19'],
  ['can i take a personal day tomorrow', '2026-12-20'],
  ['request off Friday, January 8, 2027', '2027-01-08'],
  ['I need 12/24/26 off', '2026-12-24'],
  ['Core can I take off next saturday', '2026-12-26'],
  ['I need Sat off', '2026-12-26'],
  ['can I have this Saturday off', '2026-12-19'],
]

const SHOULD_NOT_MATCH: string[] = [
  // the audit case + clamp/temperature phrasings
  'take off the clamp at 37 degrees',
  'When should I take off the cross clamp at 37 degrees?',
  'Should we take off the clamp at 37 or wait for 36?',
  'take off the clamp when nasopharyngeal temp is 37',
  'I need to take off the cross clamp at 34 degrees, is that ok',
  'request off pump at 36.5 degrees',
  'when do we come off bypass at 37 degrees',
  'I want to come off pump at 36 degrees nasopharyngeal',
  'need off bypass by 1500',
  'take off the vent at 2 L/min',
  'can I take off the tourniquet on the venous line',
  'want to take off ultrafiltration at hematocrit 28',
  'need to take 500 ml off with the hemoconcentrator',
  'can I take off 1 liter with MUF',
  'how much volume should I take off on CPB 2',
  'request ACT on April 15 case',
  'need heparin dose for 80 kg patient',
  'want flow at 2.4 L/min/m2',
  'take off the aortic cannula after protamine 50 mg',
  'can I take off the sucker on day 2',
  'need to wean off ECMO by Friday',
  'I need to wean off pump on Friday case',
  'take the patient off pump Friday',
  'can we take the clamp off at 37',
  'what is the off pump CABG protocol for April 15',
  'Take off cannula 21 Fr',
  'when to take off the cardioplegia line at 4 degrees',
  'need off-pump data for June 2',
  'request off the circuit May 4 case report',
  'I need off pump times for Monday cases',
  'when can I turn off the heater cooler at 37 C',
  'off bypass 37',
  'need to take off the clamp tomorrow at 37',
  // statements / not requests / vague
  "I'm off Friday",
  'Friday off',
  'off tomorrow',
  'I need time off',
  'who is off Friday',
  'what day is my time off',
  'I need a day off',
  // impossible or far dates
  'request off February 30',
  'request off 13/40',
  'I need 1/1/2037 off',
  'request off 4/15/2025',
  'request off Friday April 15', // April 15 2027 is a Thursday
]

let fail = 0
for (const [msg, want] of SHOULD_MATCH) {
  const r = parseTimeOffRequest(msg, NOW)
  if (!r || r.date !== want) { fail++; console.log(`FAIL (should match ${want}): "${msg}" -> ${r ? r.date : 'null'}`) }
}
for (const msg of SHOULD_NOT_MATCH) {
  const r = parseTimeOffRequest(msg, NOW)
  if (r) { fail++; console.log(`FAIL (should NOT match): "${msg}" -> ${r.date}`) }
}
const dateChecks: [unknown, boolean][] = [
  ['2026-12-25', true], ['2037-12-19', false], ['2026-02-30', false], ['12/25/2026', false], [null, false], ['2026-12-18', true],
]
for (const [d, want] of dateChecks) {
  if (isValidTimeOffDate(d, NOW) !== want) { fail++; console.log(`FAIL isValidTimeOffDate(${d}) != ${want}`) }
}
const total = SHOULD_MATCH.length + SHOULD_NOT_MATCH.length + dateChecks.length
console.log(fail ? `${fail} of ${total} checks failed` : `All ${total} checks passed`)
process.exit(fail ? 1 : 0)
