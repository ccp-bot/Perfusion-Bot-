// COR answer check — Safety check 1 (Dec 2026).
//
// Why: on Dec 15–18 COR answered "1.62 BSA, what fem cannulas" with the CHEST column of a pediatric ECMO chart
// (20 Fr Edwards / 29/29/29). The PDF table had been flattened into one run of words, so the model guessed which
// value belonged to which column. The numbers were in the document — just not on a femoral line.
//
// What it does, for any answer that gives numbers from the knowledge base:
//   1. The model must copy the supporting text word-for-word into QUOTE: lines (see the chat system prompt).
//   2. Code checks each quote really is in a retrieved document, and that every number in the answer is in a quote.
//   3. A second Claude pass checks each value sits under the SAME label in the quote (femoral vs central,
//      arterial vs venous, weight/BSA band, drug, device). A quote without clear labels fails.
// If 2 or 3 fails, the answer is withheld: the user sees the exact document text instead, and a Report is filed.
// The verified quotes are shown under every answer so a perfusionist can see where each number came from.

import Anthropic from '@anthropic-ai/sdk'
import { COPY_RUN_LIMIT, TEXTBOOK_QUOTE_MAX_SENTENCES, TEXTBOOK_QUOTE_MAX_WORDS, longestCopiedRun, namesReference, withoutShortQuotations } from './referenceLibrary'

// kind: 'textbook' and 'standard' come from the reference library (app/lib/referenceLibrary.ts); anything else is a
// hospital document, IFU, taught rule or note.
export type CheckSource = { name: string; content: string; kind?: 'textbook' | 'standard' | 'document' }
export type SourceQuote = { text: string; doc: string | null }
export type AnswerCheckStatus = 'not_needed' | 'verified' | 'blocked' | 'unchecked'
// textbookCopy: the longest run of words the answer copied from a textbook, when it is over COPY_RUN_LIMIT
// (logged for review; it never withholds an answer).
export type AnswerCheck = { status: AnswerCheckStatus; quotes: SourceQuote[]; problems: string[]; textbookCopy?: { words: number; doc: string | null; sample: string }; repaired?: boolean }

// Normalize text so a faithful quote matches the document despite curly quotes, dashes, spacing or bold marks.
export function norm(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/\*\*|__|`/g, '')
    .replace(/[\u201C\u201D\u2033\u201E]/g, '"')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u2013\u2014\u2212\u2010\u2011]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .trim()
}

// Pull QUOTE: lines out of the model's answer. Returns the answer without them, and the quotes.
export function splitQuotes(answer: string): { body: string; quotes: string[] } {
  const keep: string[] = []
  const quotes: string[] = []
  for (const line of (answer || '').split('\n')) {
    const bare = line.replace(/^[\s>*\u2022-]+/, '').replace(/\*\*/g, '')
    const m = bare.match(/^QUOTE\s*:\s*(.+)$/i)
    if (m) {
      let q = m[1].trim()
      if (/^["\u201C]/.test(q) && /["\u201D]$/.test(q) && q.length > 2) q = q.slice(1, -1).trim()
      if (q) quotes.push(q)
    } else {
      keep.push(line)
    }
  }
  return { body: keep.join('\n').replace(/\n{3,}/g, '\n\n').trim(), quotes }
}

// Every number in a piece of text: 18, 3/8, 29/29/29, 1.62, 0.035 …
export function numberTokens(s: string): string[] {
  const t = norm(s).replace(/(\d),(\d{3})\b/g, '$1$2')
  const found = t.match(/\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)*/g) || []
  return Array.from(new Set(found.map(x => x.replace(/\s+/g, ''))))
}

// Numbers that are part of a citation, not a clinical value: "6th ed.", "sixth edition" has none, "(2018)",
// "chapter 12", "section 4.2". Removed before the answer's numbers are counted, so naming a textbook's edition never
// needs a QUOTE (and never blocks an answer). Only used on the answer, never on quotes or documents.
export function withoutCitationNumbers(s: string): string {
  return (s || '')
    .replace(/\b\d{1,2}(?:st|nd|rd|th)\s*(?:ed\b\.?|edition\b)/gi, ' ')
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
    .replace(/\b(?:chapter|ch\.|section|standard|guideline|appendix|table|figure|fig\.)\s+\d+(?:\.\d+)*[a-z]?/gi, ' ')
    // Chemical formulas, not values: MgSO4, NaHCO3, CO2, SvO2, PaCO2, H2O (a digit right after a letter).
    .replace(/\b(?=[A-Za-z]*[\d\u2080-\u2089])(?:[A-Z][a-z]?[\d\u2080-\u2089]*){2,}\b|\bO[2\u2082]\b/g, ' ')
    // Labels, not values: "Step 1", "Class 2a", "Phase 3", "Tier 1", "Option 2".
    .replace(/\b(?:step|class|phase|tier|option|stage|level of evidence)\s+\d+[a-c]?\b/gi, ' ')
    // Names, not values: "2-site cannulation", "3-way stopcock", "2-lumen" (run 11: "2-site ECMO chart" withheld an answer).
    .replace(/\b\d+-(?:site|lumen|way|port|stage|vessel|chamber|stop|limb)\b/gi, ' ')
}

// The most text a quote may silently skip between two of its pieces. Enough to drop a sentence or two inside one
// table row or paragraph ("Neck arterial 18 Fr Fem-Flex."), not enough to stitch two different rows together.
const MAX_SKIP = 200

// Do the pieces appear in this text, in order, each starting within MAX_SKIP characters of the previous one?
function inOrderNearby(hay: string, pieces: string[]): boolean {
  let start = hay.indexOf(pieces[0])
  while (start !== -1) {
    let pos = start + pieces[0].length
    let ok = true
    for (let i = 1; i < pieces.length; i++) {
      const next = hay.indexOf(pieces[i], pos)
      if (next === -1 || next - pos > MAX_SKIP) { ok = false; break }
      pos = next + pieces[i].length
    }
    if (ok) return true
    start = hay.indexOf(pieces[0], start + 1)
  }
  return false
}

// Which document (if any) contains this quote. The quote is split into pieces at "...", and after each sentence,
// colon or semicolon; every piece must be copied exactly, in order, close together, inside ONE paragraph (or table
// row) of one document. So a quote may leave out a sentence (models often do, without marking it) but cannot
// combine text from different rows or paragraphs.
//
// Second try, for text pulled out of PDFs (Dec 2026, audit F6): words split across a line break ("require- ments")
// are joined on both sides, and for reference books and standards stray spaces inside words ("PO 2", "Venoarterial
// Extracorporeal") are ignored. A space between two digits is NEVER dropped, so "2 4" can't pass as "24".
const dehyphen = (s: string) => s.replace(/(?<=[a-z])-(?=[a-z])/g, '')
const despace = (s: string) => s.replace(/(?<!\d) | (?!\d)/g, '')
export function locateQuote(quote: string, sources: CheckSource[]): string | null {
  const parts = norm(quote)
    .split(/\[?\.\.\.\]?|(?<=[.:;])\s+/)
    .map(p => p.trim().replace(/^[.,;:\s]+|[.,;:\s]+$/g, ''))
    .filter(p => p.length >= 3)
  if (parts.length === 0) return null
  for (const s of sources) {
    const paragraphs = (s.content || '').split(/\n\s*\n/).map(norm)
    if (paragraphs.some(p => inOrderNearby(p, parts))) return s.name
  }
  for (const s of sources) {
    const loose = s.kind === 'textbook' || s.kind === 'standard' ? (t: string) => despace(dehyphen(t)) : dehyphen
    const lp = parts.map(loose).filter(p => p.length >= 3)
    if (lp.length === 0) continue
    const paragraphs = (s.content || '').split(/\n\s*\n/).map(p => loose(norm(p)))
    if (paragraphs.some(p => inOrderNearby(p, lp))) return s.name
  }
  return null
}

// Text scanned from a printed book sometimes comes out as garbage ("V b1 00d = volume of blood needed ... desir ed
// hernatrocit on CPR"). A quote like that is copied word for word, so it would pass; it must not count as evidence.
// Flags tokens that mix letters and digits in ways real text doesn't (b1, 00d, Hct.,) or carry stray symbols.
const OK_UNIT = /^\d+(?:\.\d+)?(?:st|nd|rd|th|fr|f|g|kg|mg|mcg|ml|l|dl|mm|cm|m|h|hr|hrs|min|s|sec|u|iu|mmhg|meq|mmol|x|c|°c|ga|lpm|kpa|%)$/i
// A letters-and-digits piece is fine when it starts with a capital (DO2i, VCO2i, PaCO2, MgSO4, V1) or is a unit or
// dose word (18Fr, 2nd, m2, q4h, x2). What's left — lower-case pieces like "b1", "00d" — is scan damage.
const okMixed = (t: string) => t.split(/[/\-\u2013\u00b7]+/).filter(Boolean).every(p =>
  !/[a-z]\d|\d[a-z]/i.test(p) || /^[A-Z]/.test(p) || OK_UNIT.test(p) || /^(?:c|d|m)?m[23\u00b2\u00b3]$/i.test(p) || /^q\d+h$/i.test(p) || /^x\d+$/i.test(p))

export function looksGarbled(text: string): boolean {
  const tokens = (text || '').split(/\s+/).map(t => t.replace(/^[(\[{"'\u201C]+|[)\]}"'\u201D.,;:]+$/g, '')).filter(Boolean)
  if (tokens.length === 0) return false
  const junk = tokens.filter(t => (/[a-z]\d|\d[a-z]/i.test(t) && !okMixed(t)) || /[\\#|~^{}]/.test(t) || /^[a-z]\.,$/i.test(t)).length
  return junk >= 2 || junk / tokens.length > 0.08
}

// A textbook QUOTE is evidence for the check, not a place to reproduce the book. If one runs past two sentences or
// 50 words, only the sentence(s) holding the answer's numbers are SHOWN (the check still reads the whole quote).
export function trimTextbookQuote(text: string, answerNumbers: string[]): string {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean)
  const wordCount = text.split(/\s+/).filter(Boolean).length
  if (sentences.length <= TEXTBOOK_QUOTE_MAX_SENTENCES && wordCount <= TEXTBOOK_QUOTE_MAX_WORDS) return text
  const want = new Set(answerNumbers)
  let keep = sentences.filter(s => numberTokens(s).some(t => want.has(t))).slice(0, TEXTBOOK_QUOTE_MAX_SENTENCES)
  if (keep.length === 0) keep = sentences.slice(0, 1)
  let out = keep.join(' ... ')
  const w = out.split(/\s+/)
  if (w.length > TEXTBOOK_QUOTE_MAX_WORDS) out = w.slice(0, TEXTBOOK_QUOTE_MAX_WORDS).join(' ') + ' ...'
  return out
}

// The part of the answer that claims to come from the knowledge base (before any general-practice supplement).
function splitAtSupplement(body: string): { kb: string; rest: string } {
  const noSources = body.replace(/^\s*SOURCES?\s*:.*$/gim, '')
  const cut = noSources.search(/to supplement|\(general practice\)|general practice\s*\)?\s*:|general guidance\s*:/i)
  return cut > 0 ? { kb: noSources.slice(0, cut), rest: noSources.slice(cut) } : { kb: noSources, rest: '' }
}

function baseName(n: string) { return n.toLowerCase().replace(/\.[a-z0-9]+$/i, '').trim() }

// Words in a document name that say nothing about WHICH document it is.
const GENERIC_NAME_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'pdf', 'docx', 'doc', 'txt', 'xlsx', 'copy', 'final', 'draft', 'new', 'old',
  'rev', 'revision', 'version', 'edition', 'ifu', 'us', 'usa', 'document', 'documents', 'file', 'chart', 'charts',
  'guide', 'guideline', 'guidelines', 'protocol', 'protocols', 'policy', 'policies', 'manual', 'instructions', 'use',
  'help', 'general', 'perfusion', 'practice', 'adult', 'pediatric', 'peds', 'set', 'sets',
])

// The SOURCES line(s) of an answer, lower-cased. These are stripped from kbPart, so they are read separately.
function sourcesLines(body: string): string {
  return (body.match(/^\s*SOURCES?\s*:.*$/gim) || []).map(l => l.replace(/^\s*SOURCES?\s*:/i, '')).join(' | ').toLowerCase()
}

// Does the SOURCES line point at the knowledge base? True when it names a retrieved document (by its full name or
// by a distinctive word from its file name, e.g. "Cannula Help" or "ELSO"), or names the institution's own material.
// Anything other than a plain "General perfusion practice" that matches a retrieved document counts. A false match
// only means the check runs when it didn't strictly have to, which is the safe direction.
export function sourcesCiteKnowledgeBase(body: string, docNames: string[]): boolean {
  const line = sourcesLines(body)
  if (!line.trim()) return false
  if (/\b(institution|institutional|your (hospital|team|department|group|protocol|chart|notes)|knowledge base|in-house|internal|taught rule)\b/.test(line)) return true
  const lineWords = new Set(line.split(/[^a-z0-9]+/).filter(Boolean))
  return docNames.some(n => {
    const b = baseName(n)
    if (b.length > 2 && line.includes(b)) return true
    const words = b.split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w) && !GENERIC_NAME_WORDS.has(w))
    return words.some(w => lineWords.has(w))
  })
}

// Split the answer into the units the check reasons about: sentences, one bullet per line. A sentence that names a
// book and ends with ":" (it introduces a formula or list) carries on to the following lines up to the next blank line.
// Abbreviations such as "ed.", "et al.", "e.g." and decimals never end a sentence.
export function answerUnits(text: string): string[] {
  const units: string[] = []
  for (const para of text.replace(/^\s*SOURCES?\s*:.*$/gim, '').split(/\n\s*\n/)) {
    for (const line of para.split('\n')) {
      if (!line.trim()) continue
      const parts = line.split(/(?<!\b(?:ed|al|e\.g|i\.e|vs|approx|Dr|Fig|No|ca)\.)(?<=[.!?])\s+(?=[A-Z(*"\u201C])/)
      for (const u of parts) if (u.trim()) units.push(u.trim())
    }
    units.push('') // paragraph break
  }
  return units
}

// The sentences of the answer that name a reference book or standard, each with the book it names.
export function referenceClaims(body: string, refNames: string[]): { text: string; book: string }[] {
  if (refNames.length === 0) return []
  const units = answerUnits(body)
  const out: { text: string; book: string }[] = []
  for (let i = 0; i < units.length; i++) {
    const book = units[i] ? namesReference(units[i], refNames) : null
    if (!book) continue
    let text = units[i]
    if (/:\s*(?:\*\*)?\s*$/.test(units[i])) { // "Falter gives this formula:" covers what follows it (past one blank line)
      let j = i + 1
      if (j < units.length && !units[j]) j++
      for (; j < units.length && units[j]; j++) text += '\n' + units[j]
    }
    out.push({ text, book })
  }
  return out
}

// Does one sentence name a hospital document (or IFU)? Its full name, or a distinctive word of 6+ letters from it
// next to a word that points at a document ("per", "according to", "guide", "protocol", ...).
function unitNamesDoc(unit: string, docNames: string[]): boolean {
  const t = unit.toLowerCase()
  // "from" is not a cue (run 8: "SaO2 from the oxygenator" matched "UCD NO for the oxygenator guideline").
  const cue = /\b(per|according|in your|saved|guide|protocol|chart|document|manual|ifu|checklist|policy)\b/.test(t)
  return docNames.some(n => {
    const b = baseName(n)
    if (b.length > 2 && t.includes(b)) return true
    if (!cue) return false
    const words = b.split(/[^a-z0-9]+/).filter(w => w.length >= 6 && !/\d/.test(w) && !GENERIC_NAME_WORDS.has(w))
    return words.some(w => new RegExp(`\\b${w}\\b`).test(t))
  })
}

// Deterministic part of the check (no AI call). Exported so it can be tested on its own.
//
// Two parts since Dec 19 2026 (audit F6):
//   HOSPITAL part — the original check, for hospital documents, IFUs, taught rules and notes. It reads the answer up to
//     any "To supplement (general practice)" part, minus the sentences that name a reference book, PLUS any later
//     sentence that names a hospital document (an answer that opens "...here's general guidance:" and then quotes the
//     cannulation guide used to skip the check entirely).
//   REFERENCE part — every sentence anywhere in the answer that names a textbook or standard: each number in it must be
//     in a QUOTE. A sentence that doesn't name a book is general practice, exactly like an answer with no documents.
// With no reference passages retrieved, the HOSPITAL part is the original check (plus the later-sentence fix).
export function precheck(args: { body: string; quotes: string[]; question: string; sources: CheckSource[]; docNames: string[] }):
  { needed: boolean; located: SourceQuote[]; problems: string[]; kbPart: string; referenceOnly: boolean } {
  const { body, quotes, question, sources, docNames } = args
  const refNames = sources.filter(s => s.kind === 'textbook' || s.kind === 'standard').map(s => s.name)
  const refSet = new Set(refNames)
  // A garbled scan (see looksGarbled) found in a book is not evidence: it counts as a quote that wasn't found.
  const located: SourceQuote[] = quotes.map(text => {
    const doc = locateQuote(text, sources)
    return { text, doc: doc && refSet.has(doc) && looksGarbled(text) ? null : doc }
  })
  const hospitalSources = sources.filter(s => !refSet.has(s.name))
  const hospitalDocNames = docNames.filter(n => !refSet.has(n))
  const skip = new Set<string>([...numberTokens(question), ...docNames.flatMap(n => numberTokens(n))])
  const numsOf = (t: string) => numberTokens(withoutCitationNumbers(t)).filter(x => !skip.has(x))

  // ── HOSPITAL part ──
  const { kb: cutPart, rest } = splitAtSupplement(body)
  const notRef = (u: string) => !refNames.length || !namesReference(u, refNames)
  const after = answerUnits(rest).filter(u => u && notRef(u) && unitNamesDoc(u, hospitalDocNames))
  const kept = refNames.length ? answerUnits(cutPart).filter(u => u && notRef(u)).join('\n') : cutPart
  const hospitalPart = [kept, ...after].join('\n')
  const opening = body.slice(0, 300)
  const saysNoKB = /i don'?t have (an? )?(institutional|saved)|no (relevant )?(institutional|saved|specific institutional) (protocol|document|guidance)/i.test(opening)
  // Quotes that belong to the hospital part: found in a hospital document, or found nowhere.
  const hospitalQuotes = located.filter(q => !q.doc || !refSet.has(q.doc))
  // The answer claims knowledge-base material if it says so in a sentence, names a retrieved document anywhere
  // (in a sentence OR on the SOURCES line), or gives QUOTE lines (only asked for when numbers come from documents).
  // Before Dec 19 2026 only the in-sentence form counted, so answers citing the document only on SOURCES skipped
  // the check entirely (audit F1).
  const attributes = /\b(per the|from the|according to|knowledge base|the .{0,60} (document|chart|protocol|guide))\b/i.test(hospitalPart)
    || hospitalDocNames.some(n => { const b = baseName(n); return b.length > 2 && hospitalPart.toLowerCase().includes(b) })
    || sourcesCiteKnowledgeBase(body, hospitalDocNames)
    || hospitalQuotes.length > 0
    || after.length > 0
  const hospitalNums = numsOf(hospitalPart)
  const hospitalNeeded = hospitalSources.length > 0 && (!saysNoKB || after.length > 0) && attributes && hospitalNums.length > 0

  // ── REFERENCE part ──
  const claims = referenceClaims(body, refNames)
  // Strict once the answer leans on a book at all (Dec 19 run 3): if it names a book anywhere — in a sentence or on
  // the SOURCES line — every number before "To supplement (general practice):" counts as credited to the books, not
  // only the sentences that name one. A miss here costs nothing: the chat then answers WITHOUT the books (today's
  // answer), so being strict only decides when a textbook answer is good enough to show.
  const citedBooks = Array.from(new Set([...claims.map(c => c.book), ...refNames.filter(n => namesReference(sourcesLines(body), [n]))]))
  const strictText = citedBooks.length > 0 ? answerUnits(cutPart).filter(u => u && !unitNamesDoc(u, hospitalDocNames)).join('\n') : ''
  const refText = [...claims.map(c => c.text), strictText].filter(Boolean).join('\n')
  const refNums = numsOf(refText).filter(t => !hospitalNeeded || !hospitalNums.includes(t))
  // A formula in an answer that leans on a book needs a quoted formula from that book, even with no digits in it
  // (Dec 19 runs: COR credited a garbled, wrong prime-blood formula to On Bypass and nothing checked it).
  const hasFormula = (t: string) => /[A-Za-z\u0394)\]_]\s*=\s*[\[(A-Za-z0-9]/.test(t)
  // A sentence that names a book and gives a formula needs a quoted formula from THAT book; any other formula in a
  // book-citing answer needs a quoted formula from one of the cited books.
  const namedFormulas = claims.filter(c => hasFormula(c.text))
  const formulaClaims = citedBooks.length > 0 && hasFormula(refText) ? (namedFormulas.length ? namedFormulas : [{ book: '', text: refText }]) : []
  const referenceNeeded = refNums.length > 0 || formulaClaims.length > 0

  const needed = hospitalNeeded || referenceNeeded
  const kbPart = [hospitalNeeded ? hospitalPart : '', referenceNeeded ? refText : ''].filter(Boolean).join('\n')
  const problems: string[] = []
  if (!needed) return { needed, located, problems, kbPart, referenceOnly: false }

  const good = located.filter(q => q.doc)
  const quoteNums = new Set(good.flatMap(q => numberTokens(q.text)))
  let hospitalProblems = 0
  if (hospitalNeeded) {
    if (hospitalQuotes.length === 0 && good.length === 0) problems.push('COR gave numbers from your documents without showing the line they came from.')
    for (const q of hospitalQuotes) if (!q.doc) problems.push(`A line COR quoted was not found word-for-word in the document ("${q.text.slice(0, 120)}").`)
    const missing = hospitalNums.filter(t => !quoteNums.has(t))
    if (missing.length > 0) problems.push(`These numbers are not in the quoted document text: ${missing.join(', ')}.`)
    hospitalProblems = problems.length
  }
  if (refNums.length > 0) {
    const books = citedBooks
    if (good.length === 0) problems.push(`COR gave numbers from ${books.join(', ')} without showing the line they came from.`)
    const missing = refNums.filter(t => !quoteNums.has(t))
    if (missing.length > 0 && good.length > 0) problems.push(`These numbers credited to ${books.join(', ')} are not in the quoted text: ${missing.join(', ')}.`)
  }
  for (const f of formulaClaims) {
    const ok = f.book ? good.some(q => q.doc === f.book && /=/.test(q.text)) : good.some(q => q.doc && /=/.test(q.text))
    if (!ok) problems.push(`COR gave a formula${f.book ? ` credited to ${f.book}` : ` while citing ${citedBooks.join(', ')}`} without quoting it from the book.`)
  }
  return { needed, located, problems, kbPart, referenceOnly: hospitalProblems === 0 && problems.length > 0 }
}

// AI part of the check: does each value sit under the same label in the quote as in the answer?
async function verifyLabels(anthropic: Anthropic, question: string, kbPart: string, quotes: SourceQuote[]):
  Promise<{ pass: boolean; problems: string[] } | null> {
  const quoteList = quotes.map((q, i) => `QUOTE ${i + 1} (from ${q.doc}): ${q.text}`).join('\n')
  const prompt = `You check a perfusion AI's answer against the exact document text it quoted. Use ONLY the quotes. No outside knowledge.

USER QUESTION:
${question}

ANSWER (the part taken from the documents):
${kbPart.trim()}

QUOTES (copied word-for-word from the documents):
${quoteList}

For EVERY value in the answer (cannula size, dose, flow, pressure, temperature, time, range, connector, etc.), check that a quote states that same value for the same thing the answer attaches it to — e.g. femoral vs central (chest) vs neck, arterial vs venous, the patient weight/BSA range, the drug, the device, the setting (ECMO vs CPB, adult vs pediatric).
FAIL if any of these is true:
- a quote has the value but not the labels needed to tie it to what the answer says it is (for example a row of numbers with no column labels on it);
- the labels in the quote are repeated, missing or contradictory, so the value could belong to more than one thing;
- the answer attaches a value to a different label, range or setting than the quote does;
- the answer presents something as applying to the user's situation when the quote is clearly for a different setting, and the answer does not say so.
PASS only if every value is clearly and unambiguously supported.

Reply with JSON only, no other text: {"pass": true or false, "problems": ["short plain-English reason", ...]}`
  try {
    const res = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1000, // 400 cut long replies off before the closing brace (Dec 19 run 4: answers shown "unchecked")
      messages: [{ role: 'user', content: prompt }],
    }, { timeout: 30_000, maxRetries: 0 })
    const text = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
    const json = text.match(/\{[\s\S]*\}/)
    if (!json) { console.error('[answer check] verifier gave no JSON', { stop: res.stop_reason, text: text.slice(0, 300) }); return null }
    const parsed = JSON.parse(json[0])
    if (typeof parsed.pass !== 'boolean') return null
    const problems = Array.isArray(parsed.problems) ? (parsed.problems as unknown[]).map(p => String(p)).filter(Boolean).slice(0, 5) : []
    return { pass: parsed.pass, problems }
  } catch (e) {
    console.error('[answer check] verifier failed', e)
    return null
  }
}

// The repair call used by checkAnswer (see there). Returns the corrected answer with its QUOTE lines, or null.
async function repairReferenceAnswer(anthropic: Anthropic, question: string, answer: string, problems: string[], sources: CheckSource[]): Promise<string | null> {
  const refs = sources.filter(s => s.kind === 'textbook' || s.kind === 'standard')
  const passages = refs.map(s => `[From ${s.kind}: ${s.name}]\n${s.content}`).join('\n\n')
  const prompt = `COR, a perfusion assistant, wrote the answer below. COR's source check rejected it:
${problems.map(p => `- ${p}`).join('\n')}

Fix ONLY that. Rules:
- A sentence or bullet that names a book or standard may only give numbers that the book's passage below states. For each such number add a line "QUOTE: <text copied exactly, character for character, from that passage>" just before the SOURCES line. For a textbook, each QUOTE is one sentence or the shortest part of one.
- Every number BEFORE "To supplement (general practice):" must be in a QUOTE line copied from a passage (or already quoted from a hospital document). A number the passages don't state is general knowledge: move it under "To supplement (general practice):" and don't credit a book with it.
- A formula you credit to a book must be quoted from the book's passage. If the passage's formula is garbled or not legible, remove the formula.
- Remove any QUOTE line that is not copied exactly from a passage.
- Change nothing else: same wording, same order, same hospital-document content, same QUOTE lines that are already right, same SOURCES line (drop a book from SOURCES only if nothing is credited to it any more).
- Output the full corrected answer and nothing else.

QUESTION: ${question}

ANSWER:
${answer}

PASSAGES:
${passages}`
  try {
    const res = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
    }, { timeout: 60_000, maxRetries: 0 })
    const text = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim()
    return text || null
  } catch (e) {
    console.error('[answer check] repair failed', e)
    return null
  }
}

export async function checkAnswer(args: {
  anthropic: Anthropic
  answerWithQuotes: string
  question: string
  sources: CheckSource[]
  docNames: string[]
}): Promise<{ body: string; check: AnswerCheck }> {
  let { body, quotes } = splitQuotes(args.answerWithQuotes)
  let pre = precheck({ body, quotes, question: args.question, sources: args.sources, docNames: args.docNames })
  let repaired = false
  // One repair try when ONLY textbook/standard sentences failed (never for hospital documents, so a chart value can't
  // be talked out of the check): COR adds the missing QUOTE lines, or takes the book's name off a number the book
  // doesn't give and moves it to general practice. The repaired answer goes through the whole check again.
  if (pre.needed && pre.referenceOnly) {
    const fixed = await repairReferenceAnswer(args.anthropic, args.question, args.answerWithQuotes, pre.problems, args.sources)
    if (fixed) {
      const s2 = splitQuotes(fixed)
      const pre2 = precheck({ body: s2.body, quotes: s2.quotes, question: args.question, sources: args.sources, docNames: args.docNames })
      if (pre2.problems.length === 0) { body = s2.body; quotes = s2.quotes; pre = pre2; repaired = true }
    }
  }
  const found = pre.located.filter(q => q.doc)
  // What the user sees: textbook quotes cut to the sentence(s) with the answer's numbers (see trimTextbookQuote).
  const textbookNames = new Set(args.sources.filter(s => s.kind === 'textbook').map(s => s.name))
  const answerNums = numberTokens(withoutCitationNumbers(pre.kbPart))
  const shown = found.map(q => (q.doc && textbookNames.has(q.doc) ? { ...q, text: trimTextbookQuote(q.text, answerNums) } : q))
  // Copying check (quotation-marked short quotes don't count). textbookNotes.ts drops a section that copies.
  const textbooks = args.sources.filter(s => s.kind === 'textbook')
  const run = textbooks.length > 0 ? longestCopiedRun(withoutShortQuotations(body), textbooks) : null
  const textbookCopy = run && run.words > COPY_RUN_LIMIT ? run : undefined
  const done = (c: AnswerCheck) => ({ body, check: { ...c, ...(textbookCopy ? { textbookCopy } : {}), ...(repaired ? { repaired } : {}) } })

  if (!pre.needed) return done({ status: 'not_needed', quotes: shown, problems: [] })
  if (pre.problems.length > 0) return done({ status: 'blocked', quotes: shown, problems: pre.problems })

  // The label check reads the FULL quotes, not the trimmed ones shown to the user.
  const v = await verifyLabels(args.anthropic, args.question, pre.kbPart, found)
  if (!v) return done({ status: 'unchecked', quotes: shown, problems: [] })
  if (!v.pass) {
    const problems = v.problems.length > 0 ? v.problems : ['The quoted document text does not clearly tie these values to what you asked.']
    return done({ status: 'blocked', quotes: shown, problems })
  }
  return done({ status: 'verified', quotes: shown, problems: [] })
}

// What the user sees instead of a withheld answer.
export function blockedMessage(check: AnswerCheck, docNames: string[]): string {
  // Name only the documents the numbers were quoted from; fall back to everything retrieved.
  const quoted = Array.from(new Set(check.quotes.map(q => q.doc).filter((d): d is string => !!d)))
  const names = (quoted.length > 0 ? quoted : docNames).map(d => d.replace(/\.[a-z0-9]+$/i, ''))
  const where = names.length ? ` (${names.join(', ')})` : ''
  const lines = [
    `I found information on this in your knowledge base${where}, but I couldn't confirm that the numbers line up with what you asked, so I'm not giving you a value.`,
    '',
    `**Why:** ${check.problems.join(' ')}`,
    '',
    check.quotes.length > 0
      ? 'Please check the original document. The exact text I found is shown below.'
      : 'Please open the original document from the sources below and check it directly.',
    'This answer was sent to the COR team for review.',
  ]
  return lines.join('\n')
}
