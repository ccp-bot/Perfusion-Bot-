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
import { referenceBook, referenceKindOf, type ReferenceDoc } from './referenceLibrary'

export const NOTES_HEADING = '**From the textbooks:**'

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
- Use ONLY the passages above. No general knowledge, no other sources.
- Each bullet names its source in the sentence, with edition, e.g. "Hensley's (6th ed.) notes that ..." or "The AmSECT Standards and Guidelines for Perfusion Practice (Standard 8.1) require ...". Never give page or chapter numbers; the passages have none. No publication years.
- TEXTBOOKS: say it in your own words; do not copy or closely follow their sentences. You may quote at most one short sentence in quotation marks. STANDARDS may be quoted word for word.
- Every number or formula you give must be shown, word for word, in a QUOTE line taken from the passage that states it. For a textbook, each QUOTE is one sentence, or the shortest part of one, showing the value and what it belongs to.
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

// Writes and checks the textbook section. Returns null when there is nothing to add or it didn't pass.
export async function makeTextbookNotes(args: { anthropic: Anthropic; question: string; refs: ReferenceDoc[] }): Promise<TextbookNotes | null> {
  const { anthropic, question, refs } = args
  if (refs.length === 0) return null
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
    return null
  }
  if (!raw || /^NONE\b/i.test(raw)) return null
  const sources: CheckSource[] = refs.map(d => ({ name: d.source_file, content: d.content, kind: referenceKindOf(d.category) || 'standard' }))
  const names = Array.from(new Set(refs.map(d => d.source_file)))
  const { body, check } = await checkAnswer({ anthropic, answerWithQuotes: raw, question, sources, docNames: names })
  // Only a section that passed is shown: verified (numbers quoted and labels confirmed) or not_needed (no numbers or
  // formulas at all). blocked / unchecked -> dropped.
  if (check.status !== 'verified' && check.status !== 'not_needed') {
    console.warn('[textbook notes] dropped', { status: check.status, problems: check.problems })
    return null
  }
  if (check.textbookCopy) {
    console.warn('[textbook notes] dropped: copied from a textbook', { words: check.textbookCopy.words, doc: check.textbookCopy.doc })
    return null
  }
  const lines = body.split('\n')
  const sourcesLine = lines.find(l => /^\s*SOURCES?\s*:/i.test(l)) || ''
  const bullets = lines.filter(l => !/^\s*SOURCES?\s*:/i.test(l)).join('\n').trim()
  if (!bullets) return null
  const listed = sourcesLine.replace(/^\s*SOURCES?\s*:/i, '').split('|').map(s => s.trim()).filter(Boolean)
  const books = names.filter(n => listed.includes(n) || bullets.toLowerCase().includes(n.toLowerCase()))
  return { bullets, books: books.length ? books : names.filter(n => listed.some(l => l.toLowerCase() === n.toLowerCase())), check }
}

// Puts the textbook section under COR's answer, before its SOURCES line, and adds the books to that line.
export function appendTextbookNotes(answer: string, notes: TextbookNotes): string {
  const lines = answer.split('\n')
  const idx = lines.findIndex(l => /^\s*SOURCES?\s*:/i.test(l))
  const section = `${NOTES_HEADING}\n${notes.bullets}`
  if (idx === -1) return `${answer.trim()}\n\n${section}${notes.books.length ? `\n\nSOURCES: ${notes.books.join(' | ')}` : ''}`
  const head = lines.slice(0, idx).join('\n').trimEnd()
  const existing = lines[idx].replace(/^\s*SOURCES?\s*:/i, '').split('|').map(s => s.trim()).filter(Boolean)
  const merged = [...existing, ...notes.books.filter(b => !existing.includes(b))]
  const rest = lines.slice(idx + 1).join('\n').trim()
  return `${head}\n\n${section}\n\nSOURCES: ${merged.join(' | ')}${rest ? `\n${rest}` : ''}`
}
