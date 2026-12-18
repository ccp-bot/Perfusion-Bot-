// "What do I need to do today?" detection — shared by the chat screen (app/page.tsx) and the server
// (app/lib/taskAssistant.ts). Pure text matching, no imports, so it is safe to bundle into the browser.
//
// Kept strict on purpose: a clinical question that happens to say "need to do" ("what do I need to do if the
// ACT is low?") must still go to the normal COR answer. Phrases that only *hint* at the checklist go through
// the task assistant's screening + Claude instead (looksLikeTaskMessage in taskAssistant.ts).

/** Lowercase, drop greetings / the wake word / "please" / "for the UC team" so only the ask is left. */
export function cleanTodoText(m: string): string {
  let t = (m || '').trim().toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")                 // curly apostrophes from iPhone keyboards
    .replace(/[?.!,\s]+$/g, '')
  // greetings + wake word ("Hey COR,", "ok core", "Cor:" — voice input often hears "core" or "chord")
  t = t.replace(/^((hey|hi|hello|ok|okay|yo|so|um|uh|alright|good morning)[\s,]+)*/, '')
  t = t.replace(/^(cor|core|chord|coar|kor|corr)\b[\s,:]*/, '')
  t = t.replace(/^((hey|hi|ok|okay|so)[\s,]+)*/, '')
  // politeness and who it's for ("for the UC team", "at UC Davis", "for us")
  for (let i = 0; i < 2; i++) {
    t = t
      .replace(/[\s,]*(please|pls|thanks|thank you)$/, '')
      .replace(/[\s,]*\b(for|at|on) (the )?(uc|ucd|uc davis|davis|perfusion|perfusion team|team|uc team|davis team|us|me|our team|my team|the department|department)( team)?$/, '')
      .replace(/^(please|can you tell me|tell me|remind me)[\s,]+/, '')
      .replace(/[?.!,\s]+$/g, '')
  }
  return t.replace(/\s+/g, ' ').trim()
}

const WHEN = "( today| now| right now| this morning| this afternoon| tonight| this shift| for today| for the day| for this shift)?"

const TODO_PATTERNS: RegExp[] = [
  // what do I need to do (today) · what should we do · what do we have to get done · what else do I need to do
  new RegExp(`^(what|wht|wat|whats|what's)( else)? (do|should|have|must|can) (i|we) (still )?(need to |have to |got to |gotta |need |have )?(do|get done|take care of|work on|knock out)${WHEN}$`),
  // what I need to do today · what we have to do (voice input drops "do")
  new RegExp(`^(what|wat) (i|we) (still )?(need to|have to|should|gotta|got to) (do|get done)${WHEN}$`),
  // what needs to be done · what has to get done today
  new RegExp(`^what (still )?(needs|has) to (be done|get done|happen)${WHEN}$`),
  // what's due · what's left · what's on the list / checklist / agenda
  new RegExp(`^(what|whats|what's|what is) ?('s|is)? ?(due|left|still due|still left|outstanding|overdue|on deck|on the (list|checklist|agenda|docket|to ?-?do list)|on my (list|checklist|to ?-?do list)|on (the|our) plate)${WHEN}$`),
  // what do we have today · what have I got today · what's going on today (needs "today"/"this shift" so it isn't small talk)
  /^(what|whats|what's) (do|have) (i|we) (got|have|got going on|have going on)( to do)? (today|this shift|for today)$/,
  // what are my tasks (today) · what are today's to-dos · what are the daily tasks
  new RegExp(`^what (are|r) (my|our|the|today's|todays) (daily )?(tasks|to ?-?dos|todos|duties|jobs|chores)${WHEN}$`),
  // show me the to do list · today's tasks · checklist · my to-do list for today · daily checklist
  new RegExp(`^(show( me)?|give me|pull up|bring up|open|get( me)?|list|see|check)? ?(today's|todays|the|my|our|the daily)? ?(daily )?(to ?-?do|todo|task|tasks|checklist|check list|list|duties)( list)?${WHEN}$`),
  // anything due (today)? · do I have anything (to do) today · any tasks today
  new RegExp(`^(anything|what's|whats|what is) (due|overdue|expiring|left)${WHEN.replace(')?', '| soon)?')}$`),
  /^(do|have) (i|we) (got|have) (anything|any tasks|anything due|stuff|things) ?(to do|due|left)? ?(today|this shift)?$/,
  /^any (tasks|to ?-?dos|todos|checks) (today|due|left|for today)$/,
]

/** True when the message is a plain "what's on today's checklist?" request. */
export function isTodayListRequest(message: string): boolean {
  const t = cleanTodoText(message)
  if (!t || t.length > 70) return false
  return TODO_PATTERNS.some(r => r.test(t))
}
