// COR reference library — published textbooks and professional standards (Dec 2026, audit F6).
//
// Why: 3,916 chunks of perfusion textbooks and AmSECT standards were loaded in April 2026 with institution_id
// 'hospital_a', no source_file and no category, so the chat never used them. Clifton decided (Dec 19 2026) to keep
// them for everyone, on one condition: COR answers from a TEXTBOOK in its own words, quotes at most a sentence or
// two, and always names the book and edition, like a research paper. Published STANDARDS (AmSECT S&G) are free
// public documents and may be quoted word for word like a hospital protocol.
//
// Storage (after supabase-relabel-reference-library.sql): institution_id 'GLOBAL', category 'Textbook' or
// 'Standard', source_file = the short name below (no digits, so an edition or year can never excuse a number from
// the answer check), metadata.source = the original PDF file name.
// Search: match_reference_library (supabase-match-reference-library.sql) searches these rows on their own. The top
// few never go into COR's main answer: they feed a separate, separately checked "From the textbooks" section
// (app/lib/textbookNotes.ts), so a book can't push out or change what COR answers from the hospital's documents.
// This file has no imports so scripts (scripts/eval-textbooks.mts) can load it directly.

export type ReferenceKind = 'textbook' | 'standard'
export const REFERENCE_CATEGORIES = ['Textbook', 'Standard'] as const
export const REFERENCE_SLOTS = 3 // passages given to the "From the textbooks" section

export type ReferenceBook = {
  source: string     // metadata.source — the original PDF file name
  name: string       // documents.source_file — short display name, no digits
  kind: ReferenceKind
  citation: string   // full reference, research-paper style
  public: boolean    // free to read online (standards) vs a purchased book
  aliases: string[]  // lower-case words that mean an answer sentence names this book; '=Text' = case-sensitive (see namesReference)
}

export const REFERENCE_BOOKS: ReferenceBook[] = [
  // Standards — free public PDFs from AmSECT; quotable word for word.
  { source: '2023 AmSECT S&G for Perfusion Practice_Digital edition.pdf', name: 'AmSECT Standards and Guidelines for Perfusion Practice', kind: 'standard', public: true,
    citation: 'American Society of ExtraCorporeal Technology. Standards and Guidelines for Perfusion Practice. AmSECT; 2023.' , aliases: ['amsect standards and guidelines for perfusion practice', 'amsect standards', 'amsect s&g', 'amsect guidelines', 'amsect'] },
  { source: 'AmSECT_MCS_SG_2016_regulatory final.pdf', name: 'AmSECT Standards and Guidelines for Mechanical Circulatory Support', kind: 'standard', public: true,
    citation: 'American Society of ExtraCorporeal Technology. Standards and Guidelines for Mechanical Circulatory Support. AmSECT; 2016.' , aliases: ['mechanical circulatory support standards', 'amsect mcs', 'amsect standards and guidelines for mechanical'] },
  { source: 'Pediatric Standards & Guidelines 2025-03-19 (1).pdf', name: 'AmSECT Standards and Guidelines for Pediatric and Congenital Perfusion Practice', kind: 'standard', public: true,
    citation: 'American Society of ExtraCorporeal Technology. Standards and Guidelines for Pediatric and Congenital Perfusion Practice. AmSECT; 2025.' , aliases: ['pediatric and congenital perfusion practice', 'amsect pediatric', 'pediatric standards'] },
  { source: 'DO2 Reference Chart pdf.pdf', name: 'Oxygen Delivery Calculation Chart', kind: 'standard', public: true,
    citation: 'Oxygen Delivery (DO2) Calculation Chart. Reference chart; publisher not recorded.' , aliases: ['oxygen delivery calculation chart', 'do2 chart', 'do2 reference chart'] },
  { source: 'Orientation and Onboarding Template_docx.pdf', name: 'Orientation and Onboarding Template', kind: 'standard', public: true,
    citation: 'Orientation and Onboarding Template. Perfusion department resource; publisher not recorded.' , aliases: ['orientation and onboarding template'] },
  { source: 'Supply Management Resource.pdf', name: 'Supply Chain Management Resource', kind: 'standard', public: true,
    citation: 'Supply Chain Management Resource. Perfusion department resource; publisher not recorded.' , aliases: ['supply chain management resource', 'supply management resource'] },

  // Textbooks — purchased, copyrighted books; own words, short quotes, always cited.
  { source: 'Barbara J. Aehlert - ACLS Study Guide-Elsevier (2021).pdf', name: 'ACLS Study Guide, sixth edition', kind: 'textbook', public: false,
    citation: 'Aehlert B. ACLS Study Guide. 6th ed. Elsevier; 2021.' , aliases: ['acls study guide', 'aehlert'] },
  { source: 'David Taggart, Yasir Abu-Omar - Core Concepts in Cardiac Surgery-Oxford University Press (2018) (1).pdf', name: 'Core Concepts in Cardiac Surgery', kind: 'textbook', public: false,
    citation: 'Taggart D, Abu-Omar Y, eds. Core Concepts in Cardiac Surgery. Oxford University Press; 2018.' , aliases: ['core concepts in cardiac surgery', 'taggart'] },
  { source: 'Florian Falter, Albert C. Perrino, Jr., Robert A. Baker - Cardiopulmonary Bypass-Cambridge University Press (2022).pdf', name: 'Cardiopulmonary Bypass (Falter, Perrino and Baker), second edition', kind: 'textbook', public: false,
    citation: 'Falter F, Perrino AC Jr, Baker RA, eds. Cardiopulmonary Bypass. 2nd ed. Cambridge University Press; 2022.' , aliases: ['falter', 'perrino', '=Cardiopulmonary Bypass ('] },
  { source: 'Glenn P. Gravlee, Karsten Bartels, Andrew D. Shaw - Hensley’s Practical Approach to Cardiothoracic Anesthesia-LWW Wolters Kluwer (2018).pdf', name: "Hensley's Practical Approach to Cardiothoracic Anesthesia, sixth edition", kind: 'textbook', public: false,
    citation: "Gravlee GP, Bartels K, Shaw AD, eds. Hensley's Practical Approach to Cardiothoracic Anesthesia. 6th ed. Wolters Kluwer; 2018." , aliases: ['hensley'] },
  { source: 'Linda B. Mongero, James R. Beck - On Bypass_ Advanced Perfusion Techniques (Current Cardiac Surgery)-Humana Press (2008).pdf', name: 'On Bypass: Advanced Perfusion Techniques', kind: 'textbook', public: false,
    citation: 'Mongero LB, Beck JR, eds. On Bypass: Advanced Perfusion Techniques. Humana Press; 2008.' , aliases: ['=On Bypass', 'advanced perfusion techniques', 'mongero'] },
  { source: "Mulroney, Susan E._Myers, Adam K._Netter, Frank Henry - Netter's essential physiology-Elsevier (2016).pdf", name: "Netter's Essential Physiology, second edition", kind: 'textbook', public: false,
    citation: "Mulroney SE, Myers AK. Netter's Essential Physiology. 2nd ed. Elsevier; 2016." , aliases: ['netter'] },
  { source: 'Terence Gourlay, Serdar Gunaydin - Minimized cardiopulmonary bypass techniques and technologies.pdf', name: 'Minimized Cardiopulmonary Bypass Techniques and Technologies', kind: 'textbook', public: false,
    citation: 'Gourlay T, Gunaydin S, eds. Minimized Cardiopulmonary Bypass Techniques and Technologies. Woodhead Publishing; 2012.' , aliases: ['minimized cardiopulmonary bypass', 'gourlay', 'gunaydin'] },
  { source: '- Extracorporeal Life Support-The ELSO Red Book, 6e-Extracorporeal Life Support Organization (2022).pdf', name: 'ELSO Red Book (Extracorporeal Life Support), sixth edition', kind: 'textbook', public: false,
    citation: 'MacLaren G, Brodie D, Lorusso R, Peek G, Thiagarajan R, Vercaemst L, eds. Extracorporeal Life Support: The ELSO Red Book. 6th ed. Extracorporeal Life Support Organization; 2022.' , aliases: ['red book'] },
  { source: 'Gregory S. Matte - Perfusion for Congenital Heart Surgery_ Notes on Cardiopulmonary Bypass for a Complex Patient Population-Wiley-Blackwell (2015).pdf', name: 'Perfusion for Congenital Heart Surgery (Matte)', kind: 'textbook', public: false,
    citation: 'Matte GS. Perfusion for Congenital Heart Surgery: Notes on Cardiopulmonary Bypass for a Complex Patient Population. Wiley-Blackwell; 2015.' , aliases: ['matte', 'perfusion for congenital heart surgery'] },
]

const BY_NAME = new Map(REFERENCE_BOOKS.map(b => [b.name, b]))

// Does this sentence name one of these reference books? Matches the book's exact name or one of its aliases.
// 'amsect' alone counts only for the adult standard, and only when that standard was retrieved.
export function namesReference(sentence: string, names: string[]): string | null {
  const t = sentence.toLowerCase().replace(/[\u2018\u2019]/g, "'")
  for (const n of names) {
    const book = BY_NAME.get(n)
    if (t.includes(n.toLowerCase())) return n
    // "=Title" aliases match case-sensitively on the original text ("On Bypass" the book, not "on bypass" the state).
    if (book && book.aliases.some(a => (a.startsWith('=') ? sentence.includes(a.slice(1)) : /^[a-z]+$/.test(a) ? new RegExp(`\\b${a}\\b`).test(t) : t.includes(a)))) return n
  }
  return null
}
export function referenceBook(name: string | null | undefined): ReferenceBook | undefined {
  return name ? BY_NAME.get(name) : undefined
}

// Is this documents row part of the reference library? (GLOBAL + Textbook/Standard category.)
export function isReferenceRow(row: { institution_id?: string | null; category?: string | null } | null | undefined): boolean {
  return !!row && row.institution_id === 'GLOBAL' && (REFERENCE_CATEGORIES as readonly string[]).includes(row.category || '')
}
export function referenceKindOf(category: string | null | undefined): ReferenceKind | null {
  return category === 'Textbook' ? 'textbook' : category === 'Standard' ? 'standard' : null
}

export type ReferenceDoc = { id: number | string; content: string; source_file: string; category: string }

// ── Checks on textbook use (used by app/lib/answerCheck.ts and the eval) ──

function words(s: string): string[] {
  return (s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9'%./-]+/g, ' ').split(' ').filter(Boolean)
}

// The longest run of consecutive words in `text` that also appears, in the same order, in one of the textbook
// passages. Used to spot an answer that copies a textbook instead of putting it in its own words.
export function longestCopiedRun(text: string, passages: { name: string; content: string }[]): { words: number; doc: string | null; sample: string } {
  const a = words(text)
  let best = { words: 0, doc: null as string | null, sample: '' }
  if (a.length === 0) return best
  for (const p of passages) {
    const b = words(p.content)
    if (b.length === 0) continue
    // Positions of each word in the passage, then extend runs (classic longest-common-substring over words).
    const pos = new Map<string, number[]>()
    b.forEach((w, i) => { const l = pos.get(w); if (l) l.push(i); else pos.set(w, [i]) })
    let prev = new Map<number, number>()
    for (let i = 0; i < a.length; i++) {
      const cur = new Map<number, number>()
      for (const j of pos.get(a[i]) || []) {
        const len = (prev.get(j - 1) || 0) + 1
        cur.set(j, len)
        if (len > best.words) best = { words: len, doc: p.name, sample: a.slice(i - len + 1, i + 1).join(' ') }
      }
      prev = cur
    }
  }
  return best
}

// Above this many words copied in a row (outside quotation marks), an answer is reproducing the book rather than
// putting it in its own words. Was 30; run 6 (Dec 19) showed 11- and 16-word copies passing, so 10.
export const COPY_RUN_LIMIT = 10

// Text with its short quotations ("..." or “...”, up to TEXTBOOK_QUOTE_MAX_WORDS words) taken out: a marked quote is
// a citation, not copying. Longer quoted spans stay in and count.
export function withoutShortQuotations(text: string): string {
  return (text || '').replace(/["\u201c]([^"\u201c\u201d\n]{1,600})["\u201d]/g, (m, inner: string) =>
    inner.trim().split(/\s+/).length <= TEXTBOOK_QUOTE_MAX_WORDS ? ' … ' : m)
}
// The most a textbook QUOTE line shows under the answer.
export const TEXTBOOK_QUOTE_MAX_WORDS = 50
export const TEXTBOOK_QUOTE_MAX_SENTENCES = 2
