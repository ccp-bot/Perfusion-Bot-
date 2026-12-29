// "From the textbooks" — the reference library's part of an answer (audit F6, Dec 2026).
//
// Why a separate section: five before/after runs (Dec 19) showed that mixing textbook passages into COR's main answer
// either let book-credited numbers slip past the answer check or, once the check was strict, threw most textbook
// answers away (13 of 16 had to be answered again). So COR's main answer is now made exactly as before, with no
// textbook passages, and IN PARALLEL a short cited textbook section is written from the passages alone. That section
// goes through the strict reference check on its own; it is added under the answer only if it passes, and silently
// dropped otherwise. The main answer can't get worse or slower because of the books.
//
// No imports beyond the SDK and sibling libs, so scripts/eval-textbooks.mts can load it.
import Anthropic from '@anthropic-ai/sdk'
import { checkAnswer, locateQuote, numberTokens, withoutCitationNumbers, type AnswerCheck, type CheckSource } from './answerCheck'
import { COPY_RUN_LIMIT, longestCopiedRun, namesReference, referenceBook, referenceKindOf, withoutShortQuotations, type ReferenceDoc } from './referenceLibrary'

export const NOTES_HEADING = '**From the textbooks:**'
// Always shown under the heading: the books are background, the hospital's protocol comes first.
export const NOTES_CAVEAT = "Published references for background. Your hospital's protocol comes first."

function notesPrompt(question: string, refs: ReferenceDoc[]): string {
  const passages = refs.map(d => {
    const book = referenceBook(d.source_file)
    const kind = referenceKindOf(d.category) === 'textbook' ? 'textbook' : 'standard'
    return `[From ${kind}: ${d.source_file}${book ? ` | Cite as: ${book.citation}` : ''}]\n${d.content}`
  }).join('\n\n')
  return `You are COR, a cardiovascular perfusion assistant. A perfusionist asked the question below. Another part of COR answers it from the hospital's documents and general practice. YOUR job is only to add what these published references say that bears directly on the question, as a short cited section.

QUESTION:
${question}

REFERENCES:
${passages}

Write 1 to 4 short hyphen bullets. Rules:
- Use ONLY the passages above. No general knowledge, no other sources. Never say what a book does NOT say, and never draw a conclusion the passage doesn't state.
- CONCEPTS ONLY: explain the why, the mechanism, the risks, what to watch for, and the options the books describe. Give NO numbers, doses, sizes, ranges, targets, settings or formulas (not even in words, like "equals" or "divided by"). Numbers come from the hospital's documents, never from this section. If a book has a value or table the perfusionist may want, you may say what it covers, e.g. "Matte's book has a cannula sizing table by patient weight."
- Lead with what bears most directly on the question. Skip anything generic.
- Each bullet names its source in the sentence, with edition, e.g. "Hensley's (6th ed.) notes that ..." or "The AmSECT Standards and Guidelines for Perfusion Practice require ...". Never give page or chapter numbers or publication years.
- Say it in your own words; never reuse more than a few words of a book in a row. STANDARDS may be quoted in quotation marks.
- Keep the passage's wording of how strong a statement is ("should include" is not "primary", "may" is not "must").
- If two books disagree, say so plainly in one bullet.
- For an emergency or a step-by-step procedure, do not write a partial list of steps; only add background (why it happens, what the books emphasize).
- Some passages were scanned from print and contain garbled text. Never use, repair or guess at garbled text.
- If a passage is for a different setting (pediatric vs adult, ECMO vs CPB, weaning vs starting), say so in the bullet.
- If the passages add nothing useful to this question, reply with exactly: NONE

Format, and nothing else:
- bullet
- bullet
SOURCES: <exact NAME of each reference you used, separated by " | ">`
}

// A bullet that states a value or a formula. Editions, standard numbers and chemical names (PaCO2) don't count.
const FORMULA_WORDS = /(=|\u00d7|\bequals\b|\bis equal to\b|\bequal to\b|\bmultiplied by\b|\bdivided by\b|\btimes the\b|\bcalculated (as|by|from)\b|\bper (kg|kilogram|m2|square))/i
// Numbers written as words that state a value: multipliers ("five times", "twice", "doubled"), fractions ("a fifth",
// "half of"), ratios ("two-to-one"), percent, "-fold", hundreds. Plain counts ("two books", "four options",
// "double-lumen") are not values (run 9: they removed good bullets).
const W = '(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)'
const NUMBER_WORDS = new RegExp(`\\b${W}\\s+times\\b|\\btwice\\b|\\b(?:halved|halving|doubled|doubling|tripled|tripling|quadrupled)\\b|\\b(?:a|one)\\s+(?:half|third|quarter|fifth|tenth)\\b|\\b(?:half|thirds?|quarters?|fifths?|tenths?)\\s+(?:of|the)\\b|\\b(?:one|${W})-to-(?:one|${W})\\b|\\b(?:one|${W})\\s+(?:hours?|minutes?|seconds?|days?|weeks?|months?)\\b|\\bpercent\\b|\\b${W}-?fold\\b|\\b(?:hundreds?|thousands?)\\b`, 'i')
export function bulletHasValue(line: string): boolean {
  return numberTokens(withoutCitationNumbers(line.replace(/\(\s*\d{4}\s*\)/g, ''))).length > 0 || FORMULA_WORDS.test(line) || NUMBER_WORDS.test(line)
}
// Keeps the bullets with no values or formulas, drops QUOTE lines and anything else, keeps SOURCES.
export function keepConceptBullets(raw: string): { text: string; dropped: number; removed: string[] } {
  let dropped = 0
  const removed: string[] = []
  const out: string[] = []
  let inBullet = false
  for (const line of raw.split('\n')) {
    if (/^\s*SOURCES?\s*:/i.test(line)) { out.push(line); inBullet = false; continue }
    if (/^\s*QUOTE\s*:/i.test(line)) { inBullet = false; continue }
    if (/^\s*[-*\u2022]\s+/.test(line)) {
      inBullet = !bulletHasValue(line)
      if (inBullet) out.push(line); else { dropped++; removed.push(line.trim()) }
      continue
    }
    // A wrapped continuation line belongs to the bullet above it.
    if (line.trim() && inBullet) { if (bulletHasValue(line)) { removed.push(`${out.pop()} ${line.trim()}`); dropped++; inBullet = false } else out[out.length - 1] += ' ' + line.trim() }
  }
  return { text: out.join('\n').trim(), dropped, removed }
}

export type TextbookNotes = { bullets: string; books: string[]; check: AnswerCheck }
export type TextbookNotesResult = { notes: TextbookNotes | null; reason: string }

// Writes and checks the textbook section. Returns null when there is nothing to add or it didn't pass.
export async function makeTextbookNotes(args: { anthropic: Anthropic; question: string; refs: ReferenceDoc[] }): Promise<TextbookNotes | null> {
  return (await makeTextbookNotesDetailed(args)).notes
}

// Same, with the reason a section wasn't made (for logs and the eval).
export async function makeTextbookNotesDetailed(args: { anthropic: Anthropic; question: string; refs: ReferenceDoc[] }): Promise<TextbookNotesResult> {
  const { anthropic, question, refs } = args
  const none = (reason: string): TextbookNotesResult => { if (refs.length) console.warn('[textbook notes] none:', reason.split(':')[0]); return { notes: null, reason } }
  if (refs.length === 0) return { notes: null, reason: 'no passages' }
  let raw = ''
  try {
    const res = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 900,
      messages: [{ role: 'user', content: notesPrompt(question, refs) }],
    }, { timeout: 60_000, maxRetries: 0 })
    raw = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim()
  } catch (e) {
    console.error('[textbook notes] failed', e)
    return none(`writer call failed: ${e instanceof Error ? e.message : String(e)}`)
  }
  if (!raw) return none('writer returned nothing')
  if (/^NONE\b/i.test(raw)) return none('writer said the passages add nothing (NONE)')
  const sources: CheckSource[] = refs.map(d => ({ name: d.source_file, content: d.content, kind: referenceKindOf(d.category) || 'standard' }))
  const names = Array.from(new Set(refs.map(d => d.source_file)))
  // Concepts only (run 7, Dec 19): a garbled scanned formula reached a user written out in words, which the number
  // check can't see. So any bullet with a number, a formula (also in words) or a QUOTE line is removed; the rest is kept.
  const kept = keepConceptBullets(raw)
  if (kept.dropped > 0) console.warn('[textbook notes] removed bullets with numbers or formulas', kept.dropped)
  if (kept.removed.some(isWarningBullet)) return none(`a warning or disagreement had a number in it, so no section: ${kept.removed.filter(isWarningBullet).join(' / ').slice(0, 300)}`)
  let items = kept.text.split('\n').filter(l => /^\s*[-*\u2022]\s+/.test(l))
  if (items.length === 0) return none(`every bullet had a number or formula (${kept.dropped} removed)`)
  // Copying is judged per bullet (run 8): one bullet that follows a book too closely is removed, not the whole section.
  const textbooks = sources.filter(x => x.kind === 'textbook')
  const copied: string[] = []
  const copiedBullets: string[] = []
  items = items.filter(b => {
    const run = textbooks.length ? longestCopiedRun(withoutShortQuotations(b), textbooks) : null
    if (run && run.words > COPY_RUN_LIMIT) { copied.push(`${run.words} words from ${run.doc}`); copiedBullets.push(b); return false }
    return true
  })
  if (copied.length) console.warn('[textbook notes] removed copied bullets', copied)
  if (copiedBullets.some(isWarningBullet)) return none(`a warning or disagreement copied a book, so no section (${copied.join('; ')})`)
  if (items.length === 0) return none(`every bullet copied a book (${copied.join('; ')})`)
  // Faithfulness (run 8): with no numbers there is nothing for the number check to test, so each bullet is read
  // against the passages by a second call. Unsupported or missing-setting bullets are removed. Fails closed.
  const judged = await judgeBullets({ anthropic, question, refs, bullets: items })
  if (!judged) return none('faithfulness check failed or timed out')
  const unsupported = items.flatMap((b, i) => (judged[i]?.ok ? [] : [`${b.slice(0, 160)} (${judged[i]?.why || 'unsupported'})`]))
  if (items.some((b, i) => !judged[i]?.ok && isWarningBullet(b))) return none(`a warning or disagreement could not be confirmed, so no section: ${unsupported.join(' / ')}`)
  items = items.filter((_, i) => judged[i]?.ok)
  if (unsupported.length) console.warn('[textbook notes] removed unsupported bullets', unsupported.length)
  if (items.length === 0) return none(`no bullet was fully supported by the passages: ${unsupported.join(' / ')}`)
  const { body, check } = await checkAnswer({ anthropic, answerWithQuotes: items.join('\n'), question, sources, docNames: names })
  // Only a section that passed is shown. With numbers removed it should be not_needed; anything else -> dropped.
  if (check.status !== 'verified' && check.status !== 'not_needed') {
    console.warn('[textbook notes] dropped', { status: check.status, problems: check.problems.length })
    return { notes: null, reason: `check ${check.status}: ${check.problems.join(' ') || '(no detail)'}` }
  }
  const bullets = body.split('\n').filter(l => !/^\s*SOURCES?\s*:/i.test(l)).join('\n').trim()
  if (!bullets) return none('nothing left after the check')
  // SOURCES lists exactly the books the kept bullets name (full name or short name, e.g. "Falter's").
  const books = names.filter(n => bullets.split('\n').some(l => bookOfBullet(l, names) === n))
  return { notes: { bullets, books, check }, reason: `shown${kept.dropped + copied.length + unsupported.length ? ` (${kept.dropped} value, ${copied.length} copied, ${unsupported.length} unsupported bullets removed)` : ''}` }
}

// A bullet that warns or says the books disagree. If such a bullet can't be shown, the section isn't shown either:
// run 9 showed head-down advice alone after Falter's warning against steep Trendelenburg was removed.
const WARNING = /\b(avoid\w*|not recommended|no longer|contraindicat\w*|warn\w*|caution\w*|danger\w*|harm\w*|worsen\w*|exacerbat\w*|disagree\w*|differs|differ from|in contrast|should not|must not|never)\b/i
export function isWarningBullet(line: string): boolean { return WARNING.test(line) }

// Which retrieved book a bullet names. The adult AmSECT standard's short alias ("AmSECT") also appears in the pediatric
// and MCS names, so the more specific names are tried first.
export function bookOfBullet(line: string, names: string[]): string | null {
  // The book named FIRST in the bullet (run 10: a Falter bullet that also mentioned Hensley's was checked against
  // Hensley's). Ties (the AmSECT names share words) go to the more specific standard.
  const ADULT = 'AmSECT Standards and Guidelines for Perfusion Practice'
  let best: { n: string; at: number } | null = null
  for (const n of names) {
    if (namesReference(line, [n]) !== n) continue
    const book = referenceBook(n)
    const lower = line.toLowerCase().replace(/[\u2018\u2019]/g, "'")
    const spots = [lower.indexOf(n.toLowerCase()), ...(book?.aliases || []).map(a => (a.startsWith('=') ? line.indexOf(a.slice(1)) : lower.search(new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))))].filter(i => i >= 0)
    const at = spots.length ? Math.min(...spots) : Number.MAX_SAFE_INTEGER
    if (!best || at < best.at || (at === best.at && best.n === ADULT)) best = { n, at }
  }
  return best ? best.n : null
}

// Drugs, solutions and devices a bullet can wrongly attach a passage to (run 11: Hensley's one-shot text, which
// never names the solution, was credited to del Nido). If a bullet names one, the named book's passage must too.
const NAMED_TERMS = ['del nido', 'custodiol', 'htk', 'bretschneider', 'buckberg', 'st. thomas', 'st thomas', 'plegisol',
  'microplegia', 'blood cardioplegia', 'crystalloid cardioplegia', 'heparin', 'protamine', 'bivalirudin', 'argatroban',
  'antithrombin', 'at3', 'at-iii', 'atiii', 'at iii', 'ffp', 'fresh frozen plasma', 'tranexamic', 'aminocaproic', 'aprotinin', 'nitric oxide',
  'milrinone', 'epinephrine', 'norepinephrine', 'vasopressin', 'phenylephrine', 'mannitol', 'albumin', 'bicarbonate',
  'calcium', 'magnesium', 'potassium', 'lidocaine', 'impella', 'cardiohelp', 'iabp', 'balloon pump', 'cell saver',
  'hemoconcentrator', 'avalon', 'crescent', 'centrifugal', 'roller pump', 'muf', 'zero-balance', 'zbuf', 'cpb', 'ecmo']
// Different spellings of the same thing (run 12: Falter writes AT3, Hensley's ATIII, Matte AT III).
const SYNONYMS: string[][] = [
  ['antithrombin', 'at3', 'at-iii', 'at iii', 'atiii', 'at-3'],
  ['ffp', 'fresh frozen plasma', 'fresh plasma'],
  ['iabp', 'balloon pump'],
  ['htk', 'custodiol', 'bretschneider'],
  ['zbuf', 'zero-balance', 'zero balance'],
  ['st. thomas', 'st thomas'],
  ['muf', 'modified ultrafiltration'],
  ['cpb', 'cardiopulmonary bypass', 'bypass'],
  ['ecmo', 'ecls', 'extracorporeal life support', 'extracorporeal membrane'],
]
export function termsMissingFromPassage(bullet: string, passage: string): string[] {
  const b = bullet.toLowerCase(), p = passage.toLowerCase().replace(/\s+/g, ' ')
  const word = (t: string) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`)
  const inPassage = (t: string) => (SYNONYMS.find(g => g.includes(t)) || [t]).some(x => word(x).test(p))
  return NAMED_TERMS.filter(t => word(t).test(b) && !inPassage(t))
}

// Reads each bullet against the passages. Returns one verdict per bullet, or null if the call failed (= drop all).
export async function judgeBullets(args: { anthropic: Anthropic; question: string; refs: ReferenceDoc[]; bullets: string[] }): Promise<{ ok: boolean; why: string }[] | null> {
  const passages = args.refs.map((d, i) => `[Passage ${i + 1} — ${d.source_file}]\n${d.content}`).join('\n\n')
  const list = args.bullets.map((b, i) => `${i + 1}. ${b.replace(/^\s*[-*\u2022]\s+/, '')}`).join('\n')
  const names = Array.from(new Set(args.refs.map(d => d.source_file)))
  const prompt = `You check a short textbook section that will be shown to a perfusionist under COR's answer.

QUESTION: ${args.question}

PASSAGES:
${passages}

BULLETS:
${list}

For each bullet, first find the sentence(s) in the passage of the book the bullet names that state its point (read the whole passage; different wording is fine). Then ok is true only if ALL of these hold:
1. Every claim in it is stated in a passage FROM THE BOOK IT NAMES (not another book's passage, not general knowledge). A claim about what a book does NOT say, or a conclusion the passage doesn't draw, is not supported. A point the passage makes about a different topic (e.g. post-bypass ultrafiltration vs zero-balance) is not supported.
2. It keeps the passage's strength of wording ("may" is not "should"; "should include" is not "primary"; a condition such as "poorly positioned cannula" is kept).
3. If the passage is clearly about a specific setting (pediatric/neonatal/congenital, weaning, VA vs VV, ECMO vs CPB, a specific device) the bullet says so, unless the question is about that same setting.
4. Nothing important is turned around (cause vs effect, order of events).
5. Every named drug, solution, device or technique in the bullet is named in that passage in connection with the point (a passage that starts mid-sentence and never names the solution does not support a claim about it).
Reply with a JSON array only, nothing after it: [{"n": 1, "ok": true or false, "evidence": ["<each supporting sentence, copied word for word from that book's passage>"], "why": "<if false: at most 12 words>"}]`
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await args.anthropic.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1500,
        messages: [{ role: 'user', content: prompt }],
      }, { timeout: 30_000, maxRetries: 0 })
      const text = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
      const arr = firstJsonArray(text) as { n: number; ok: boolean; evidence?: string | string[]; why?: string }[] | null
      if (!arr) { console.warn('[textbook notes] faithfulness reply unreadable', { attempt }); continue }
      return args.bullets.map((bullet, i) => {
        const v = arr.find(x => Number(x.n) === i + 1)
        if (!v) return { ok: false, why: 'no verdict' }
        if (v.ok !== true) return { ok: false, why: v.why || 'unsupported' }
        // The supporting sentence must really be in the passage of the book the bullet names (run 9: points from
        // Hensley's were credited to Falter's).
        const book = bookOfBullet(bullet, names)
        if (!book) return { ok: false, why: 'names no retrieved book' }
        const ownRefs = args.refs.filter(d => d.source_file === book).sort((a, b) => Number(a.id) - Number(b.id))
        const kind = referenceKindOf(ownRefs[0]?.category) || 'standard'
        // Each chunk on its own, plus the book's chunks joined in order (run 11: a sentence split across two chunks).
        const own = [...ownRefs.map(d => ({ name: book, content: d.content, kind })), { name: book, content: ownRefs.map(d => d.content).join(' '), kind }]
        const missingTerms = termsMissingFromPassage(bullet.replace(/^\s*[-*\u2022]\s+/, '').replace(new RegExp(book.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ''), ownRefs.map(d => d.content).join(' '))
        if (missingTerms.length) return { ok: false, why: `${book} passage never names ${missingTerms.join(', ')}` }
        // Each sentence of the evidence is looked up on its own (run 10: real sentences from different parts of a
        // passage failed when looked up as one block). Every one must be in the named book.
        const ev = Array.isArray(v.evidence) ? v.evidence.map(String) : String(v.evidence || '').split(/(?<=[.!?;])\s+|\s*(?:\.\.\.|\u2026)\s*/)
        const pieces = ev.map(x => x.trim()).filter(x => x.split(/\s+/).length >= 3)
        if (pieces.length === 0) return { ok: false, why: 'no supporting text given' }
        const missing = pieces.filter(x => !locateQuote(x, own))
        if (missing.length) return { ok: false, why: `supporting text not found in ${book}: "${missing[0].slice(0, 80)}"` }
        return { ok: true, why: '' }
      })
    } catch (e) {
      console.warn('[textbook notes] faithfulness check failed', { attempt, e })
    }
  }
  return null
}

// The first complete JSON array in a reply (text after it is ignored).
export function firstJsonArray(text: string): unknown[] | null {
  const start = text.indexOf('[')
  if (start === -1) return null
  for (let end = text.indexOf(']', start); end !== -1; end = text.indexOf(']', end + 1)) {
    try { const v = JSON.parse(text.slice(start, end + 1)); if (Array.isArray(v)) return v } catch { /* keep looking */ }
  }
  return null
}

// When the section and COR's answer above it disagree on a value or a recommendation, say so in one line.
// Returns null when they agree, when there's nothing to compare, or on any failure (the caveat line still shows).
export async function compareWithAnswer(args: { anthropic: Anthropic; question: string; answer: string; notes: TextbookNotes }): Promise<string | null> {
  try {
    const res = await args.anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 200,
      messages: [{ role: 'user', content: `A perfusionist asked: ${args.question}

ANSWER (from the hospital's documents and general practice):
${args.answer}

TEXTBOOK SECTION (shown under the answer):
${args.notes.bullets}

Does the textbook section give a value, range, size or recommendation that differs from or conflicts with the answer on the same point? Small wording differences, extra detail, or a different patient group clearly labelled do not count.
Reply with JSON only: {"differs": true or false, "topic": "<if true: the point they differ on, at most 8 words, no numbers>"}` }],
    }, { timeout: 15_000, maxRetries: 0 })
    const text = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
    const m = text.match(/\{[\s\S]*\}/)
    if (!m) return null
    const j = JSON.parse(m[0]) as { differs?: boolean; topic?: string }
    if (!j.differs) return null
    const topic = (j.topic || '').replace(/[0-9]/g, '').replace(/[*_`\[\]<>]/g, '').trim().slice(0, 80)
    return `**Note:** the textbooks differ from the answer above${topic ? ` on ${topic}` : ''}. Check your hospital's protocol.`
  } catch (e) {
    console.warn('[textbook notes] compare failed', e)
    return null
  }
}

// Puts the textbook section under COR's answer, before its SOURCES line, and adds the books to that line.
export function appendTextbookNotes(answer: string, notes: TextbookNotes, differs?: string | null): string {
  const lines = answer.split('\n')
  const idx = lines.findIndex(l => /^\s*SOURCES?\s*:/i.test(l))
  const section = `${NOTES_HEADING}\n${NOTES_CAVEAT}\n${notes.bullets}${differs ? `\n\n${differs}` : ''}`
  if (idx === -1) return `${answer.trim()}\n\n${section}${notes.books.length ? `\n\nSOURCES: ${notes.books.join(' | ')}` : ''}`
  const head = lines.slice(0, idx).join('\n').trimEnd()
  const existing = lines[idx].replace(/^\s*SOURCES?\s*:/i, '').split('|').map(s => s.trim()).filter(Boolean)
  const merged = [...existing, ...notes.books.filter(b => !existing.includes(b))]
  const rest = lines.slice(idx + 1).join('\n').trim()
  return `${head}\n\n${section}\n\nSOURCES: ${merged.join(' | ')}${rest ? `\n${rest}` : ''}`
}
