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
import { checkAnswer, type AnswerCheck, type CheckSource } from './answerCheck'
import { namesReference, referenceBook, referenceKindOf, type ReferenceDoc } from './referenceLibrary'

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
- Lead with what the question asks for. If a passage states the value, range, size, dose or formula the perfusionist is asking about, GIVE it (with its QUOTE line). A bullet that only says "the book has a table" or "the book discusses this" is useless: leave it out.
- Each bullet names its source in the sentence, with edition, e.g. "Hensley's (6th ed.) notes that ..." or "The AmSECT Standards and Guidelines for Perfusion Practice (Standard 8.1) require ...". Never give page or chapter numbers; the passages have none. No publication years.
- TEXTBOOKS: say it in your own words; do not copy or closely follow their sentences. Never reuse more than a few words of a textbook in a row unless they are inside quotation marks, and quote at most one short sentence per bullet. STANDARDS may be quoted word for word.
- Every number or formula you give must be shown, word for word, in a QUOTE line taken from the passage that states it. For a textbook, each QUOTE is one sentence, or the shortest part of one, showing the value and what it belongs to. A value from a TABLE may be used only if the passage shows what the row and the column mean (headers or a caption); the QUOTE then includes the row label with the values, and the bullet says what each value is (e.g. weight range, cannula, size).
- Keep the passage's wording of how strong a statement is ("should include" is not "primary", "may" is not "must").
- Some passages were scanned from print and contain garbled text. Never use, repair or guess at garbled text.
- If a passage is for a different setting (pediatric vs adult, ECMO vs CPB), say so in the bullet.
- If the passages add nothing useful to this question, reply with exactly: NONE

Format, and nothing else:
- bullet
- bullet
QUOTE: <exact text from a passage>
SOURCES: <exact NAME of each reference you used, separated by " | ">`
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
  const { body, check } = await checkAnswer({ anthropic, answerWithQuotes: raw, question, sources, docNames: names })
  // Only a section that passed is shown: verified (numbers quoted and labels confirmed) or not_needed (no numbers or
  // formulas at all). blocked / unchecked -> dropped.
  if (check.status !== 'verified' && check.status !== 'not_needed') {
    console.warn('[textbook notes] dropped', { status: check.status, problems: check.problems })
    return { notes: null, reason: `check ${check.status}: ${check.problems.join(' ') || '(no detail)'}` }
  }
  if (check.textbookCopy) {
    console.warn('[textbook notes] dropped: copied from a textbook', { words: check.textbookCopy.words, doc: check.textbookCopy.doc })
    return { notes: null, reason: `copied ${check.textbookCopy.words} words in a row from ${check.textbookCopy.doc}: "${check.textbookCopy.sample}"` }
  }
  const lines = body.split('\n')
  const sourcesLine = lines.find(l => /^\s*SOURCES?\s*:/i.test(l)) || ''
  const bullets = lines.filter(l => !/^\s*SOURCES?\s*:/i.test(l)).join('\n').trim()
  if (!bullets) return none('nothing left after the check')
  // Every book the section names (full name or short name, e.g. "Falter's") or lists goes on SOURCES.
  const listed = sourcesLine.replace(/^\s*SOURCES?\s*:/i, '').split('|').map(s => s.trim()).filter(Boolean)
  const books = names.filter(n =>
    listed.some(l => l.toLowerCase() === n.toLowerCase() || namesReference(l, [n]) === n) ||
    bullets.split('\n').some(l => namesReference(l, [n]) === n))
  return { notes: { bullets, books, check }, reason: 'shown' }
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
