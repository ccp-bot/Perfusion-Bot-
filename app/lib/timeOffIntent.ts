// Time-off request detection for the chat box ("I need Friday off", "request off April 15").
// Pure text matching, no imports, so it is safe to bundle into the browser (used by app/page.tsx).
//
// Kept strict on purpose (audit F5): the old loose regex turned "take off the clamp at 37 degrees" into a
// time-off request for 2037, because it grabbed any "word + number" and handed it to new Date(), which Chrome
// and Android happily parse. Now:
//   1. the WHOLE message must be one of a few day-off sentence shapes (anchored, start to end), and
//   2. the date must be a real calendar date we parse ourselves (never new Date(string)), and
//   3. the date must fall between today and one year from now.
// Anything else — every clinical question — falls through to the normal COR answer.

export type TimeOffRequest = {
  /** Local calendar date, YYYY-MM-DD (no UTC shift). */
  date: string
  /** Same date at local midnight, for display. */
  when: Date
  /** The date words as typed ("friday", "april 15"). */
  dateText: string
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5,
  jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11,
}
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const WEEKDAY_ABBR: Record<string, string> = {
  sun: 'sunday', mon: 'monday', tue: 'tuesday', tues: 'tuesday', wed: 'wednesday', thu: 'thursday',
  thur: 'thursday', thurs: 'thursday', fri: 'friday', sat: 'saturday',
}

const MONTH_RE = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const DAY_RE = '(?:[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?'
const WEEKDAY_RE = '(?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day)?|tuesday|wednesday|thursday|saturday'

// One date, and nothing else. Optional "on/for" and "this/next/the" in front.
const DATE_RE = [
  'today', 'tomorrow',
  `(?:(?:this|next|this coming|coming) )?(?:${WEEKDAY_RE})`,
  `(?:(?:${WEEKDAY_RE}),? )?${MONTH_RE} ${DAY_RE}(?:,? \\d{4})?`,   // (friday) april 15 (2027)
  `(?:the )?${DAY_RE} (?:of )?${MONTH_RE}(?:,? \\d{4})?`,              // 15 april · the 15th of april
  '\\d{1,2}/\\d{1,2}(?:/(?:\\d{2}|\\d{4}))?',                          // 4/15 · 4/15/27 · 4/15/2027
].join('|')
const D = `(?:(?:on|for) )?(${DATE_RE})`

// The asking part people put in front ("can I", "I'd like to", "I need to").
// ("I'm off Friday" is a statement, not a request, so it is left to COR.)
const ASK = "(?:i (?:need|want|would like|'d like|wanna|would love)(?: to)?|(?:can|could|may) i(?: please)?|i'd like to|i)"
// What they are asking for.
const OFF = '(?:the day off|a day off|day off|time off|pto|a pto day|pto day|a vacation day|vacation day|a personal day|personal day)'
const VERB = '(?:request(?:ing)?|take|taking|have|get|getting|put in for|put in a request for|book|schedule)'
// Every request must start with an ask or a verb: "off friday" or "friday off" on its own is not enough.
const LEAD = `(?:${ASK} (?:${VERB} |need |want )?|${VERB} |need |want )`

const PATTERNS: RegExp[] = [
  // request off april 15 · i need off friday · can i take off tomorrow · i'd like to request off on 4/15
  new RegExp(`^${LEAD}off ${D}$`),
  // i need friday off · can i have april 15 off · request 4/15 off · take tomorrow off
  new RegExp(`^${LEAD}${D} off$`),
  // i need a day off on friday · request time off for 4/15 · can i take pto tomorrow · pto request for friday
  new RegExp(`^${LEAD}${OFF}(?: request)? ${D}$`),
  // i need friday as a day off · can i take friday as pto
  new RegExp(`^${LEAD}${D} (?:as )?${OFF}$`),
  // time off request for friday · day off request: april 15 · pto request 4/15
  new RegExp(`^(?:${OFF}|off) request:? ${D}$`),
  // put me down as off friday · mark me off on 4/15 · put me off tomorrow
  new RegExp(`^(?:please )?(?:put|mark) me (?:down )?(?:as )?off ${D}$`),
]

/** Lowercase, drop greetings / the wake word / "please" / "thanks" so only the ask is left. */
export function cleanTimeOffText(m: string): string {
  let t = (m || '').trim().toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[?.!,\s]+$/g, '')
  t = t.replace(/^((hey|hi|hello|ok|okay|so|um|uh|good morning)[\s,]+)*/, '')
  t = t.replace(/^(cor|core|chord|coar|kor|corr)\b[\s,:]*/, '')
  for (let i = 0; i < 2; i++) {
    t = t
      .replace(/[\s,]*(please|pls|thanks|thank you|if possible|if that's ok|if that's okay)$/, '')
      .replace(/^(please|hey|hi)[\s,]+/, '')
      .replace(/[?.!,\s]+$/g, '')
  }
  return t.trim()
}

function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Build a local date only if the day really exists (no Feb 31 rolling into March). */
function realDate(y: number, m: number, d: number): Date | null {
  const dt = new Date(y, m, d)
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d ? dt : null
}

/** Month + day with no year → the next time that date comes round (today counts). */
function nextOccurrence(m: number, d: number, today: Date): Date | null {
  const y = today.getFullYear()
  const thisYear = realDate(y, m, d)
  if (thisYear && thisYear >= today) return thisYear
  return realDate(y + 1, m, d) || realDate(y + 4, m, d) // Feb 29 lands on the next leap year (then rejected as too far)
}

/** Parse one date phrase from DATE_RE. Returns local midnight, or null. */
export function parseTimeOffDate(text: string, now: Date = new Date()): Date | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (t === 'today') return today
  if (t === 'tomorrow') return new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)

  // weekday, optionally "this"/"next"
  let m = t.match(/^(?:(this|next|this coming|coming) )?([a-z]+)$/)
  if (m) {
    const name = WEEKDAYS.includes(m[2]) ? m[2] : WEEKDAY_ABBR[m[2]] || WEEKDAY_ABBR[m[2].replace(/day$/, '')]
    const idx = name ? WEEKDAYS.indexOf(name) : -1
    if (idx < 0) return null
    let diff = (idx - today.getDay() + 7) % 7
    // "friday" or "next friday" said on a Friday = a week out (as before); "this friday" on a Friday = today.
    if (diff === 0 && m[1] !== 'this') diff = 7
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() + diff)
  }

  // (weekday,) month day (, year)
  m = t.match(/^(?:[a-z]+,? )?([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/)
  if (!m) {
    // (the) day (of) month (, year)
    const r = t.match(/^(?:the )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)\.?(?:,? (\d{4}))?$/)
    if (r) m = [r[0], r[2], r[1], r[3]] as unknown as RegExpMatchArray
  }
  if (m) {
    const mon = MONTHS[m[1]]
    if (mon === undefined) return null
    const day = Number(m[2])
    const dt = m[3] ? realDate(Number(m[3]), mon, day) : nextOccurrence(mon, day, today)
    // A weekday typed with the date must agree with it ("friday april 15" when the 15th is a Wednesday → reject).
    const wd = t.match(/^([a-z]+),? [a-z]+\.? \d/)
    if (dt && wd) {
      const name = WEEKDAYS.includes(wd[1]) ? wd[1] : WEEKDAY_ABBR[wd[1]] || WEEKDAY_ABBR[wd[1].replace(/day$/, '')]
      if (!name || WEEKDAYS.indexOf(name) !== dt.getDay()) return null
    }
    return dt
  }

  // m/d(/yy|/yyyy)
  m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/)
  if (m) {
    const mon = Number(m[1]) - 1, day = Number(m[2])
    if (!m[3]) return nextOccurrence(mon, day, today)
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return realDate(y, mon, day)
  }
  return null
}

/**
 * If the whole message is a clear day-off request with one valid date (today up to one year ahead),
 * return it. Otherwise null, and the message goes to the normal COR answer.
 */
export function parseTimeOffRequest(message: string, now: Date = new Date()): TimeOffRequest | null {
  const t = cleanTimeOffText(message)
  if (!t || t.length > 120) return null
  for (const re of PATTERNS) {
    const m = t.match(re)
    if (!m) continue
    const dateText = m[1]
    const when = parseTimeOffDate(dateText, now)
    if (!when) return null
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const limit = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate())
    if (when < today || when > limit) return null
    return { date: ymd(when), when, dateText }
  }
  return null
}

/** Server-side guard: a YYYY-MM-DD string for a real date within the allowed window. */
export function isValidTimeOffDate(date: unknown, now: Date = new Date()): boolean {
  if (typeof date !== 'string') return false
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return false
  const dt = realDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (!dt) return false
  // A day of slack either side for time zones between the browser and the server.
  const lo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const hi = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() + 1)
  return dt >= lo && dt <= hi
}
