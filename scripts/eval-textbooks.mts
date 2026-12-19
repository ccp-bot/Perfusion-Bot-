// Before/after answers for the reference library (textbooks + AmSECT standards) — audit F6, Dec 2026.
//
// For each question it makes COR's main answer once with the live prompt (app/lib/chatPrompt.ts) and checks it with
// main's live answer check and this branch's; and, in parallel, the separate "From the textbooks" section
// (app/lib/textbookNotes.ts) from up to REFERENCE_SLOTS reference passages, shown only if it passes its own check.
// It also measures how many words in a row the textbook section copied from a book.
//
// Read-only: it never writes to the database. Works before AND after supabase-relabel-reference-library.sql:
// before the relabel, reference passages are found among the old 'hospital_a' rows by metadata.source.
//
// Run (needs .env.local with NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY):
//   npx tsx scripts/eval-textbooks.mts [groupId=1] [out=evals/textbooks-before-after.md]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { createClient } from '@supabase/supabase-js'
import { buildChatSystemPrompt, buildInstitutionalSection } from '../app/lib/chatPrompt'
import { longestCopiedRun, withoutShortQuotations, REFERENCE_BOOKS, REFERENCE_SLOTS, isReferenceRow, type ReferenceDoc } from '../app/lib/referenceLibrary'
import { makeTextbookNotesDetailed, appendTextbookNotes, compareWithAnswer } from '../app/lib/textbookNotes'
import { blockedMessage, checkAnswer, type CheckSource } from '../app/lib/answerCheck'

if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
// BEFORE is checked with the answer check exactly as it is live on main (fetched from git), AFTER with this branch's.
let liveCheck: typeof checkAnswer = checkAnswer
try {
  execSync('git fetch -q origin main')
  writeFileSync('scripts/.answerCheck-main.ts', execSync('git show origin/main:app/lib/answerCheck.ts').toString())
  liveCheck = (await import(pathToFileURL(process.cwd() + '/scripts/.answerCheck-main.ts').href)).checkAnswer
} catch (e) { console.warn('Could not load main\'s answer check; BEFORE uses this branch\'s check.', e) }
const groupId = process.argv[2] || '1'
const outPath = process.argv[3] || 'evals/textbooks-before-after.md'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY!, timeout: 100_000, maxRetries: 1 })

const QUESTIONS = [
  // Real questions from COR Reports
  '1.62 bsa what fem cannulas do i need',
  '25 kg kid I’m doing an MVR. What cannulation should I do?',
  'On bypass doing zero balance ultrafiltration, how much should I take off?',
  'avr today. what do i need to know',
  'What is NRP',
  'Catrip is doing a MVR today. what do i need?',
  // Questions the textbooks and standards cover
  'What ACT do I need before going on bypass?',
  'What DO2 should I target on bypass and how do I calculate it?',
  'Starting VV ECMO on an adult, what initial blood flow and sweep should I use?',
  'Massive air embolism on CPB, what are the steps?',
  'Alpha-stat vs pH-stat, when do I use each?',
  'What causes harlequin syndrome on VA ECMO and how do I fix it?',
  'Neonatal CPB prime: what hematocrit should I aim for and how do I calculate the blood needed?',
  'How do I manage heparin resistance before bypass?',
  'What does AmSECT say about monitoring anticoagulation on bypass?',
  'del Nido cardioplegia dose and redosing interval?',
]

const BY_SOURCE = new Map(REFERENCE_BOOKS.map(b => [b.source, b]))
const STOP = new Set(['need','with','what','does','your','this','that','from','have','they','will','about','give','patient','using','used','should','when','were','here','there','their','would','much','many','some','then','than','into','over','under','also','like','want','tell','make','these','those','them','please'])

// Same rules as app/api/chat/route.ts (no user id: no personal docs or notes, like a member who saved none).
const inGroup = (info: any) => info && !info.archived && (info.institution_id === 'GLOBAL' || String(info.group_id) === String(groupId))

async function retrieve(question: string) {
  const emb = (await openai.embeddings.create({ model: 'text-embedding-3-small', input: question })).data[0].embedding
  // Usual documents — exactly the live path (match_documents_scoped leaves the reference library out).
  const { data: sem, error } = await db.rpc('match_documents_scoped', { query_embedding: emb, match_threshold: 0.4, match_count: 10, p_group_id: groupId, p_user_id: null, p_include_team_chat: false })
  if (error) throw new Error(`match_documents_scoped: ${error.message}`)
  const semanticDocs = (sem || []).filter((m: any) => inGroup(m) && !isReferenceRow(m) && m.category !== 'TeamChat').slice(0, 5)
  const terms = Array.from(new Set((question.toLowerCase().match(/[a-z]{4,}/g) || []).filter(w => !STOP.has(w)))).slice(0, 8)
  let keywordDocs: any[] = []
  if (terms.length) {
    const { data: kw } = await db.from('documents').select('id, content, group_id, institution_id, archived, source_file, user_id')
      .in('category', ['Protocol', 'Policy', 'Equipment']).or(terms.map(t => `content.ilike.%${t}%`).join(',')).limit(100)
    keywordDocs = (kw || []).filter(inGroup).map((d: any) => ({ ...d, score: terms.filter(t => (d.content || '').toLowerCase().includes(t)).length }))
      .sort((a: any, b: any) => b.score - a.score).slice(0, 3)
  }
  const seen = new Set<any>(); const finalDocs: any[] = []
  for (const d of [...keywordDocs, ...semanticDocs]) if (!seen.has(d.id)) { seen.add(d.id); finalDocs.push(d) }
  const docs = finalDocs.slice(0, 6)

  // Reference passages: the new function once the relabel has run, otherwise the old rows, found the same way.
  let refs: ReferenceDoc[] = []
  const lib = await db.rpc('match_reference_library', { query_embedding: emb, match_threshold: 0.4, match_count: REFERENCE_SLOTS })
  if (!lib.error && (lib.data || []).length > 0) {
    refs = (lib.data || []).map((d: any) => ({ id: d.id, content: d.content, source_file: d.source_file, category: d.category }))
  } else {
    const { data: all, error: e2 } = await db.rpc('match_documents', { query_embedding: emb, match_threshold: 0.4, match_count: 60 })
    if (e2) throw new Error(`match_documents: ${e2.message}`)
    const ids = (all || []).map((m: any) => m.id)
    const { data: meta } = ids.length ? await db.from('documents').select('id, institution_id, source_file, user_id, group_id, metadata').in('id', ids) : { data: [] as any[] }
    const byId = new Map((meta || []).map((m: any) => [m.id, m]))
    for (const m of all || []) {
      const info: any = byId.get(m.id)
      const book = info && info.institution_id === 'hospital_a' && !info.source_file && !info.user_id && !info.group_id ? BY_SOURCE.get(info.metadata?.source) : undefined
      if (book && refs.length < REFERENCE_SLOTS) refs.push({ id: m.id, content: m.content, source_file: book.name, category: book.kind === 'textbook' ? 'Textbook' : 'Standard' })
    }
  }
  refs = refs.filter(r => !seen.has(r.id))
  return { docs, refs }
}

async function taughtRules() {
  const { data: g } = await db.from('documents').select('content').eq('institution_id', 'GLOBAL').eq('category', 'Protocol').is('source_file', null).neq('archived', true).limit(50)
  const { data: t } = await db.from('documents').select('content').eq('group_id', groupId).eq('folder', 'Team Rules').neq('archived', true).limit(50)
  return [...(g || []), ...(t || [])].map((r: any) => (r.content || '').trim()).filter(Boolean)
}

const docName = (d: any) => (d.source_file && d.source_file !== 'Manual Entry' && d.source_file !== '__folder__' ? d.source_file : 'Saved note/entry')

// COR's main answer, exactly as the live chat makes it (textbook passages are never in it).
async function mainAnswer(question: string, docs: any[], rules: string[]) {
  const context = docs.map(d => `[From document: ${docName(d)}]\n${d.content}`).join('\n\n')
  const overrideSection = rules.length
    ? `\n\nCORRECTIONS YOU MUST APPLY (taught by the COR team and this institution) — these are AUTHORITATIVE and OVERRIDE everything below, including saved protocol documents and your own general knowledge. If a protocol document or your default answer conflicts with any rule here, FOLLOW THE RULE.
Apply these SILENTLY and naturally — just give the corrected answer as if it were always the right one. Do NOT announce that a correction was applied, do NOT write "per institutional correction" or similar, do NOT explain why, and do NOT state obvious facts. Keep the answer clean and concise:\n- ${rules.join('\n- ')}` : ''
  const system = buildChatSystemPrompt({ templatesSection: '', overrideSection, institutionalSection: buildInstitutionalSection(context), notesSection: '' })
  const res = await anthropic.messages.create({ model: 'claude-sonnet-4-6', max_tokens: 2048, system, messages: [{ role: 'user', content: question }] })
  const raw = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
  const usedDocs = Array.from(new Set(docs.map(d => d.source_file).filter(n => n && n !== 'Manual Entry' && n !== '__folder__')))
  const sources: CheckSource[] = [
    ...docs.map(d => ({ name: docName(d), content: d.content || '' })),
    ...rules.map(r => ({ name: 'Taught rule', content: r })),
  ]
  // The same answer text through main's live check (BEFORE) and this branch's check (AFTER).
  const [live, branch] = await Promise.all([
    liveCheck({ anthropic, answerWithQuotes: raw, question, sources, docNames: usedDocs }),
    checkAnswer({ anthropic, answerWithQuotes: raw, question, sources, docNames: usedDocs }),
  ])
  return { live, branch }
}

const rules = await taughtRules()
const rows: any[] = []
for (const q of QUESTIONS) {
  process.stdout.write(`${q} ... `)
  // One retry per question (a database statement timeout killed run 3 at question 15); partial results saved as we go.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { docs, refs } = await retrieve(q)
      const [main, made] = await Promise.all([mainAnswer(q, docs, rules), makeTextbookNotesDetailed({ anthropic, question: q, refs })])
      const notes = made.notes
      const notesReason = made.reason
      // Same as the route: the section shows only under a shown (not withheld) answer.
      const blocked = main.branch.check.status === 'blocked'
      const mainShown = blocked ? blockedMessage(main.branch.check, docs.map(docName)) : main.branch.body
      const differs = notes && !blocked ? await compareWithAnswer({ anthropic, question: q, answer: main.branch.body, notes }) : null
      const shown = notes && !blocked ? appendTextbookNotes(mainShown, notes, differs) : mainShown
      const tb = refs.filter(r => r.category === 'Textbook').map(r => ({ name: r.source_file, content: r.content }))
      const copy = notes && tb.length ? longestCopiedRun(withoutShortQuotations(notes.bullets), tb) : { words: 0, doc: null, sample: '' }
      rows.push({ q, docs: docs.map(docName), refs: refs.map(r => r.source_file), main, notes, notesReason, differs, shown, copy })
      console.log(`${main.live.check.status} / ${main.branch.check.status}; textbook section ${notes ? 'SHOWN' : notesReason}${differs ? ' (DIFFERS)' : ''}; copied run ${copy.words}`)
      break
    } catch (e) {
      console.log(`attempt ${attempt} failed: ${(e as Error).message}`)
      if (attempt === 2) rows.push({ q, error: (e as Error).message })
    }
  }
  writeFileSync(outPath.replace(/\.md$/, '.json'), JSON.stringify(rows, null, 2))
}
const failed = rows.filter(r => r.error)
rows.splice(0, rows.length, ...rows.filter(r => !r.error))

const esc = (s: string) => s.replace(/\r/g, '')
const lines: string[] = []
lines.push(`# Textbook section: before vs after (audit F6)`, '', `Run ${new Date().toISOString()} · hospital group ${groupId} · model claude-sonnet-4-6 · ${QUESTIONS.length} questions`, '',
  'The main answer is made once, exactly as live COR makes it, and checked with both main\'s live check and this branch\'s. The "From the textbooks" section is made separately from the reference passages and shown only if it passed its own check.', '')
lines.push('| # | Question | Reference passages | Main answer check (live → branch) | Textbook section | Longest copied run (words) |', '|---|---|---|---|---|---|')
rows.forEach((r, i) => lines.push(`| ${i + 1} | ${r.q} | ${r.refs.length ? r.refs.join('; ') : '(none)'} | ${r.main.live.check.status} → ${r.main.branch.check.status} | ${r.notes && r.main.branch.check.status === 'blocked' ? 'made, hidden (answer withheld)' : r.notes ? `shown (${r.notes.check.status}${r.notes.check.repaired ? ', after one repair' : ''}${r.differs ? '; differs from answer' : ''})` : `not shown: ${String(r.notesReason || '-').replace(/\|/g, '/').slice(0, 160)}`} | ${r.copy.words} |`))
rows.forEach((r, i) => {
  lines.push('', `## ${i + 1}. ${r.q}`, '', `Documents: ${r.docs.join('; ') || '(none)'}`, `Reference passages: ${r.refs.join('; ') || '(none)'}`, '')
  lines.push(`### Shown answer — main check live: ${r.main.live.check.status}${r.main.live.check.problems.length ? ` (${r.main.live.check.problems.join(' ')})` : ''}; branch: ${r.main.branch.check.status}${r.main.branch.check.problems.length ? ` (${r.main.branch.check.problems.join(' ')})` : ''}`, '', esc(r.shown), '')
  const quotes = [...r.main.branch.check.quotes, ...(r.notes ? r.notes.check.quotes : [])]
  if (quotes.length) lines.push('Quotes shown:', ...quotes.map((q: any) => `> "${q.text}" — ${q.doc}`), '')
  if (r.copy.words) lines.push(`Longest run copied from a textbook in the textbook section: ${r.copy.words} words (${r.copy.doc}): "${r.copy.sample}"`)
})
if (failed.length) lines.push('', `Not run (errors): ${failed.map(f => `${f.q} — ${f.error}`).join('; ')}`)
writeFileSync(outPath, lines.join('\n'))
writeFileSync(outPath.replace(/\.md$/, '.json'), JSON.stringify(rows, null, 2))
console.log(`\nWrote ${outPath}`)
