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
import { checkAnswer, numberTokens, withoutCitationNumbers, type AnswerCheck, type CheckSource } from './answerCheck'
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
const FORMULA_WORDS = /(=|\u00d7|\bequals?\b|\bequal to\b|\bmultiplied by\b|\bdivided by\b|\btimes the\b|\bformula\b|\bcalculated (as|by|from)\b|\bratio of\b|\bper (kg|kilogram|m2|square))/i
// Numbers written as words ("five times", "a fifth", "two-to-one", "twice"). "one", "first" and "second" are left out:
// they are everyday words ("one of the risks", "second edition").
const NUMBER_WORDS = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half|halved?|halving|double[ds]?|doubling|twice|triple[ds]?|tripling|quarter|third|fourth|fifth|tenth|percent|dozen|fold)\b|\b\w+-to-\w+\b/i
export function bulletHasValue(line: string): boolean {
  return numberTokens(withoutCitationNumbers(line.replace(/\(\s*\d{4}\s*\)/g, ''))).length > 0 || FORMULA_WORDS.test(line) || NUMBER_WORDS.test(line)
}
// Keeps the bullets with no values or formulas, drops QUOTE lines and anything else, keeps SOURCES.
export function keepConceptBullets(raw: string): { text: string; dropped: number } {
  let dropped = 0
  const out: string[] = []
  let inBullet = false
  for (const line of raw.split('\n')) {
    if (/^\s*SOURCES?\s*:/i.test(line)) { out.push(line); inBullet = false; continue }
    if (/^\s*QUOTE\s*:/i.test(line)) { inBullet = false; continue }
    if (/^\s*[-*\u2022]\s+/.test(line)) {
      inBullet = !bulletHasValue(line)
      if (inBullet) out.push(line); else dropped++
      continue
    }
    // A wrapped continuation line belongs to the bullet above it.
    if (line.trim() && inBullet) { if (bulletHasValue(line)) { out.pop(); dropped++; inBullet = false } else out[out.length - 1] += ' ' + line.trim() }
  }
  return { text: out.join('\n').trim(), dropped }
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
  const none = (reason: string): TextbookNotesResult => { if (refs.length) console.warn('[textbook notes] none:', reason); return { notes: null, reason } }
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
  if (kept.dropped > 0) console.warn('[textbook notes] removed bullets with numbers or formulas', { count: kept.dropped })
  let items = kept.text.split('\n').filter(l => /^\s*[-*\u2022]\s+/.test(l))
  if (items.length === 0) return none(`every bullet had a number or formula (${kept.dropped} removed)`)
  // Copying is judged per bullet (run 8): one bullet that follows a book too closely is removed, not the whole section.
  const textbooks = sources.filter(x => x.kind === 'textbook')
  const copied: string[] = []
  items = items.filter(b => {
    const run = textbooks.length ? longestCopiedRun(withoutShortQuotations(b), textbooks) : null
    if (run && run.words > COPY_RUN_LIMIT) { copied.push(`${run.words} words from ${run.doc}`); return false }
    return true
  })
  if (copied.length) console.warn('[textbook notes] removed copied bullets', copied)
  if (items.length === 0) return none(`every bullet copied a book (${copied.join('; ')})`)
  // Faithfulness (run 8): with no numbers there is nothing for the number check to test, so each bullet is read
  // against the passages by a second call. Unsupported or missing-setting bullets are removed. Fails closed.
  const judged = await judgeBullets({ anthropic, question, refs, bullets: items })
  if (!judged) return none('faithfulness check failed or timed out')
  const unsupported = items.flatMap((b, i) => (judged[i]?.ok ? [] : [`${b.slice(0, 80)} (${judged[i]?.why || 'unsupported'})`]))
  items = items.filter((_, i) => judged[i]?.ok)
  if (unsupported.length) console.warn('[textbook notes] removed unsupported bullets', unsupported)
  if (items.length === 0) return none(`no bullet was fully supported by the passages: ${unsupported.join(' / ')}`)
  const { body, check } = await checkAnswer({ anthropic, answerWithQuotes: items.join('\n'), question, sources, docNames: names })
  // Only a section that passed is shown. With numbers removed it should be not_needed; anything else -> dropped.
  if (check.status !== 'verified' && check.status !== 'not_needed') {
    console.warn('[textbook notes] dropped', { status: check.status, problems: check.problems })
    return { notes: null, reason: `check ${check.status}: ${check.problems.join(' ') || '(no detail)'}` }
  }
  const bullets = body.split('\n').filter(l => !/^\s*SOURCES?\s*:/i.test(l)).join('\n').trim()
  if (!bullets) return none('nothing left after the check')
  // SOURCES lists exactly the books the kept bullets name (full name or short name, e.g. "Falter's").
  const books = names.filter(n => bullets.split('\n').some(l => namesReference(l, [n]) === n))
  return { notes: { bullets, books, check }, reason: `shown${kept.dropped + copied.length + unsupported.length ? ` (${kept.dropped} value, ${copied.length} copied, ${unsupported.length} unsupported bullets removed)` : ''}` }
}

// Reads each bullet against the passages. Returns one verdict per bullet, or null if the call failed (= drop all).
export async function judgeBullets(args: { anthropic: Anthropic; question: string; refs: ReferenceDoc[]; bullets: string[] }): Promise<{ ok: boolean; why: string }[] | null> {
  const passages = args.refs.map((d, i) => `[Passage ${i + 1} — ${d.source_file}]\n${d.content}`).join('\n\n')
  const list = args.bullets.map((b, i) => `${i + 1}. ${b.replace(/^\s*[-*\u2022]\s+/, '')}`).join('\n')
  try {
    const res = await args.anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 800,
      messages: [{ role: 'user', content: `You check a short textbook section that will be shown to a perfusionist under COR's answer.

QUESTION: ${args.question}

PASSAGES:
${passages}

BULLETS:
${list}

For each bullet, ok is true only if ALL of these hold:
1. Every claim in it is stated in a passage FROM THE BOOK IT NAMES (not another passage, not general knowledge). A claim about what a book does NOT say, or a conclusion the passage doesn't draw, is not supported.
2. It keeps the passage's strength of wording ("may" is not "should"; "should include" is not "primary"; a condition such as "poorly positioned cannula" is kept).
3. If the passage is clearly about a specific setting (pediatric/neonatal/congenital, weaning, VA vs VV, ECMO vs CPB, a specific device) the bullet says so, unless the question is about that same setting.
4. It matches the passage's scope (e.g. a "goal per m2" is not "no set volume").
Reply with JSON only: [{"n": 1, "ok": true or false, "why": "<if false: at most 12 words>"}, ...]` }],
    }, { timeout: 30_000, maxRetries: 0 })
    const text = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
    const m = text.match(/\[[\s\S]*\]/)
    if (!m) return null
    const arr = JSON.parse(m[0]) as { n: number; ok: boolean; why?: string }[]
    return args.bullets.map((_, i) => {
      const v = arr.find(x => Number(x.n) === i + 1)
      return { ok: v?.ok === true, why: v?.why || (v ? '' : 'no verdict') }
    })
  } catch (e) {
    console.warn('[textbook notes] faithfulness check failed', e)
    return null
  }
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
