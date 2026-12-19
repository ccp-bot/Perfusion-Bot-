// COR Daily Task Assistant — scheduling logic, database access, and the three bot actions:
//   1. getTodayList      — daily tasks, weekly/quarterly due today, overdue (days), equipment expiring ≤ 30 days
//   2. markTasksDone     — log who did a task and when
//   3. updateEquipment   — new tag / new expiration date when an item is swapped (or add a new item)
// plus undoLastCompletion for "oops, wrong one".
//
// All "dates" here are plain 'YYYY-MM-DD' strings in the DEPARTMENT's timezone (Vercel runs in UTC,
// so "today" must be worked out in Pacific time, not server time).

import { supabaseFetch } from './timeouts'
import { createClient } from '@supabase/supabase-js'

export const DEPT_TZ = process.env.DEPT_TIMEZONE || 'America/Los_Angeles'
const SUPER_OWNER = 'cliftonmarschel@gmail.com'
export const EXPIRY_WINDOW_DAYS = 30
const LOOKBACK_DAYS = 400 // how far back we look for missed occurrences (covers a full quarterly cycle)

// Service-role client: the three task tables have row-level security on with no public policies,
// so only the server (with SUPABASE_SERVICE_ROLE_KEY) can read or write them.
export const hasServiceKey = !!process.env.SUPABASE_SERVICE_ROLE_KEY
export const tasksDb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: supabaseFetch() } }
)

// ── Types ──────────────────────────────────────────────────────
export type Frequency = 'daily' | 'weekly' | 'quarterly'

export interface Task {
  id: string
  group_id: string
  task_code: string
  name: string
  frequency: Frequency
  due_rule: string
  weekdays: number[] // daily: days it applies · weekly: due day(s). 0 = Sun … 6 = Sat
  months: number[]   // quarterly: months whose first full week it is due (1 = Jan)
  details: string | null
  sort_order: number
  active: boolean
  start_date: string
  equipment_category?: string | null // tapping this task opens the equipment in this group (ECMO, Cart, Liver)
}

export interface LastDone {
  task_id: string
  completed_at: string
  completed_on: string
  done_by_name: string
}

export interface Equipment {
  id: string
  location: string
  item: string
  tag: string | null
  expiration_date: string | null
  notes: string | null
  updated_by: string | null
  updated_at: string | null
  category?: string | null // which task's dropdown it lives in (ECMO, Cart, Liver), or none
  sort_order?: number | null // manual order in its dropdown (e.g. Cart #3, Cart #2 (TAVR), TAVR bag…); none → after, by name
  does_not_expire?: boolean  // switched on for items with no expiration (ECMO 1/4" dry, Cell saver)
}

/** True when an item has no usable date and isn't marked "doesn't expire" — i.e. its date is missing. */
function missingDate(e: Equipment): boolean { return !e.does_not_expire && !isValidDate(e.expiration_date) }
/** Usable expiration date, or null (none, invalid, or the item doesn't expire). */
function expDate(e: Equipment): string | null { return !e.does_not_expire && isValidDate(e.expiration_date) ? e.expiration_date : null }

/** Equipment order: by location, then sort_order (items without one go after), then name (Cart 2 before Cart 10). */
export function equipmentOrder(a: Equipment, b: Equipment): number {
  return a.location.localeCompare(b.location, undefined, { numeric: true })
    || (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9)
    || a.item.localeCompare(b.item, undefined, { numeric: true })
}

export interface Occurrence {
  countFrom: string // earliest completion date that counts toward this occurrence
  start: string     // first day it shows as due
  end: string       // last day before it becomes overdue
}

export type TaskStatus =
  | { kind: 'done'; doneOn: string; doneAt: string; doneBy: string; current: Occurrence }
  | { kind: 'due'; occ: Occurrence }
  | { kind: 'overdue'; occ: Occurrence; days: number }
  | { kind: 'not_due' }

// ── Date helpers ───────────────────────────────────────────────
const WD_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** 'YYYY-MM-DD' of an instant, in the department timezone. */
export function localDate(d: Date, tz = DEPT_TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
/** '7:04 AM' of an instant, in the department timezone. */
export function localTime(d: Date, tz = DEPT_TZ): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(d)
}
function noonUTC(s: string): Date { return new Date(s + 'T12:00:00Z') }
export function addDays(s: string, n: number): string {
  const d = noonUTC(s)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** a − b, in whole days. */
export function diffDays(a: string, b: string): number {
  return Math.round((noonUTC(a).getTime() - noonUTC(b).getTime()) / 86400000)
}
export function weekday(s: string): number { return noonUTC(s).getUTCDay() }
export function isValidDate(s: any): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = noonUTC(s)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
/** 'Tue 12/8' */
export function shortDay(s: string): string {
  const [, m, d] = s.split('-').map(Number)
  return `${WD_SHORT[weekday(s)]} ${m}/${d}`
}
/** '12/08/2026' — same style as the rest of COR. */
export function mdy(s: string): string {
  const [y, m, d] = s.split('-')
  return `${m}/${d}/${y}`
}
function pad2(n: number): string { return String(n).padStart(2, '0') }
function maxDate(a: string, b: string): string { return a > b ? a : b }

/** Minutes the timezone is ahead of UTC at a given instant (e.g. −480 for PST). */
function tzOffsetMinutes(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at)
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value)
  const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((asUTC - at.getTime()) / 60000)
}
/** 'YYYY-MM-DDTHH:MM' wall-clock time in the department → real instant. */
export function zonedToUtc(local: string, tz = DEPT_TZ): Date | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/)
  if (!m) return null
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0)
  const off1 = tzOffsetMinutes(new Date(guess), tz)
  let ts = guess - off1 * 60000
  const off2 = tzOffsetMinutes(new Date(ts), tz)
  if (off2 !== off1) ts = guess - off2 * 60000
  const out = new Date(ts)
  return isNaN(out.getTime()) ? null : out
}

// ── Due-date rules ─────────────────────────────────────────────
// daily     — due each day in `weekdays`. Not done that day → overdue from the next day.
// weekly    — due on its weekday(s). Done any earlier day that same Mon–Sun week also counts
//             (QCs run Monday cover Tuesday). Not done → overdue from the day after.
// quarterly — due the first FULL Monday–Sunday week of each month in `months`
//             (first Monday on or after the 1st). Done any time from the 1st of that month counts.
//             Shows every day of that week until done; overdue from the following Monday.
// One completion clears the backlog: if carts weren't checked Tue or Wed, checking them Thu clears both.

/** First Monday on or after the 1st of the month. */
export function firstFullWeekStart(year: number, month: number): string {
  const first = `${year}-${pad2(month)}-01`
  const wd = weekday(first)
  return addDays(first, (8 - wd) % 7) // Mon → +0, Tue → +6, Sun → +1
}
function mondayOf(s: string): string { return addDays(s, -((weekday(s) + 6) % 7)) }

/** Every occurrence of a task whose window overlaps [from, to], oldest first. */
export function occurrencesBetween(task: Pick<Task, 'frequency' | 'weekdays' | 'months'>, from: string, to: string): Occurrence[] {
  const out: Occurrence[] = []
  if (from > to) return out
  const days = new Set(task.weekdays && task.weekdays.length ? task.weekdays : [0, 1, 2, 3, 4, 5, 6])

  if (task.frequency === 'quarterly') {
    const months = task.months && task.months.length ? task.months : [1, 4, 7, 10]
    const y0 = Number(from.slice(0, 4)) - 1
    const y1 = Number(to.slice(0, 4))
    for (let y = y0; y <= y1; y++) {
      for (const m of [...months].sort((a, b) => a - b)) {
        const start = firstFullWeekStart(y, m)
        const end = addDays(start, 6)
        if (end >= from && start <= to) out.push({ countFrom: `${y}-${pad2(m)}-01`, start, end })
      }
    }
    return out
  }

  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!days.has(weekday(d))) continue
    if (task.frequency === 'daily') {
      out.push({ countFrom: d, start: d, end: d })
    } else {
      // weekly: count completions from the Monday of this week, or the day after an earlier due day this week
      const monday = mondayOf(d)
      let countFrom = d
      while (countFrom > monday && !days.has(weekday(addDays(countFrom, -1)))) countFrom = addDays(countFrom, -1)
      out.push({ countFrom, start: d, end: d })
    }
  }
  return out
}

/** Where a task stands today, given its most recent completion. */
export function taskStatus(task: Task, last: LastDone | null, today: string): TaskStatus {
  const from = maxDate(task.start_date || today, addDays(today, -LOOKBACK_DAYS))
  const occs = occurrencesBetween(task, from, today)
  const L = last?.completed_on || null
  const unsatisfied = occs.filter(o => !L || L < o.countFrom)

  if (unsatisfied.length === 0) {
    const current = occs.find(o => o.start <= today && today <= o.end)
    if (current && last) {
      return { kind: 'done', doneOn: last.completed_on, doneAt: last.completed_at, doneBy: last.done_by_name, current }
    }
    return { kind: 'not_due' }
  }
  const first = unsatisfied[0]
  if (first.end < today) return { kind: 'overdue', occ: first, days: diffDays(today, first.end) }
  return { kind: 'due', occ: first }
}

/** Next date (after today) a task comes due — used in replies like "next due Fri 12/18". */
export function nextDue(task: Task, today: string): string | null {
  const next = occurrencesBetween(task, addDays(today, 1), addDays(today, 400)).find(o => o.start > today)
  return next ? next.start : null
}

// ── Today's list ───────────────────────────────────────────────
export interface ListEntry { task: Task; status: TaskStatus; last: LastDone | null }
export interface ExpiringEntry { eq: Equipment; daysLeft: number; noDate?: boolean; needsDate?: boolean } // noDate: flagged for having no date

/** Carts with no expiration date count as expired (department rule). Other groups: no date = needs a check. */
export function noDateMeansExpired(category?: string | null): boolean {
  return (category || '').toLowerCase() === 'cart'
}
/**
 * What a missing expiration date means, by group (items switched to "doesn't expire" are never flagged):
 *   Cart → 'expired' · Inventory → 'needs-date' (red flag: someone needs to enter the date) · others → not flagged
 */
export function noDateFlag(category?: string | null): 'expired' | 'needs-date' | null {
  const c = (category || '').toLowerCase()
  return c === 'cart' ? 'expired' : c === 'inventory' ? 'needs-date' : null
}
export interface TodayList {
  today: string
  daily: ListEntry[]
  dueToday: ListEntry[]
  overdue: ListEntry[]
  expiring: ExpiringEntry[]
}

export function buildTodayList(tasks: Task[], lastDone: Record<string, LastDone>, equipment: Equipment[], today: string): TodayList {
  const active = tasks.filter(t => t.active).sort((a, b) => a.sort_order - b.sort_order || a.task_code.localeCompare(b.task_code))
  const entries: ListEntry[] = active.map(task => {
    const last = lastDone[task.id] || null
    return { task, last, status: taskStatus(task, last, today) }
  })

  // 1. Every daily task scheduled today (or still outstanding from an earlier day)
  const daily = entries.filter(e => e.task.frequency === 'daily' && e.status.kind !== 'not_due')
  // 2. Weekly / quarterly due today (or this week, for quarterly) — open, or finished today
  const dueToday = entries.filter(e =>
    e.task.frequency !== 'daily' && (
      e.status.kind === 'due' ||
      (e.status.kind === 'overdue' && occurrencesBetween(e.task, today, today).some(o => o.start <= today && today <= o.end)) ||
      e.status.kind === 'done' // 'done' always means the occurrence covering today is done
    ))
  // 3. Anything not done since it was due — most days overdue first
  const overdue = entries
    .filter(e => e.status.kind === 'overdue')
    .sort((a, b) => (b.status as any).days - (a.status as any).days)
  // 4. Equipment expiring within 30 days (already-expired included) — soonest first
  const expiring: ExpiringEntry[] = equipment
    .filter(eq => expDate(eq) ? diffDays(expDate(eq)!, today) <= EXPIRY_WINDOW_DAYS : missingDate(eq) && !!noDateFlag(eq.category))
    .map(eq => expDate(eq) ? { eq, daysLeft: diffDays(expDate(eq)!, today) }
      : { eq, daysLeft: -99999, noDate: true, needsDate: noDateFlag(eq.category) === 'needs-date' })
    .sort((a, b) => a.daysLeft - b.daysLeft || a.eq.location.localeCompare(b.eq.location) || a.eq.item.localeCompare(b.eq.item))

  return { today, daily, dueToday, overdue, expiring }
}

/** Tasks still open today, for "still to do" lines after logging something. */
export function openItems(list: TodayList): ListEntry[] {
  const seen = new Set<string>()
  const out: ListEntry[] = []
  for (const e of [...list.overdue, ...list.daily, ...list.dueToday]) {
    if (e.status.kind === 'done' || e.status.kind === 'not_due' || seen.has(e.task.id)) continue
    seen.add(e.task.id)
    out.push(e)
  }
  return out.sort((a, b) => a.task.sort_order - b.task.sort_order || a.task.task_code.localeCompare(b.task.task_code))
}

// ── Formatting (COR style: bold lead-ins + hyphen bullets, no headers/tables/emojis) ──
function taskLabel(t: Task): string { return t.name } // codes (D-01…) stay internal; staff see names
function plural(n: number, word: string): string { return `${n} ${word}${n === 1 ? '' : 's'}` }

export function equipmentLine(eq: Equipment): string {
  const bits = [eq.location, eq.item].filter(Boolean).join(' · ')
  const tag = eq.tag ? ` · tag ${eq.tag}` : ''
  const exp = eq.expiration_date ? ` (exp ${mdy(eq.expiration_date)})` : ''
  return `${bits}${tag}${exp}`
}

export function expiryPhrase(daysLeft: number, noDate = false, needsDate = false): string {
  if (noDate && needsDate) return '**No expiration date**'
  if (noDate) return '**EXPIRED — no expiration date**'
  if (daysLeft < 0) return `**EXPIRED ${plural(-daysLeft, 'day')} ago**`
  if (daysLeft === 0) return '**Expires today**'
  if (daysLeft === 1) return '**1 day**'
  return daysLeft <= 7 ? `**${daysLeft} days**` : `${daysLeft} days`
}

function whenLabel(doneOn: string, doneAt: string, today: string): string {
  return doneOn === today ? localTime(new Date(doneAt)) : shortDay(doneOn)
}

function overdueDetail(e: ListEntry): string {
  const st = e.status as Extract<TaskStatus, { kind: 'overdue' }>
  const lastBit = e.last ? `last done ${shortDay(e.last.completed_on)}` : 'never logged'
  if (e.task.frequency === 'daily') return lastBit
  if (e.task.frequency === 'quarterly') return `due week of ${shortDay(st.occ.start)} · ${lastBit}`
  return `due ${shortDay(st.occ.start)} · ${lastBit}`
}

export function formatTodayList(list: TodayList): string {
  const { today } = list
  const lines: string[] = []
  const [, , d] = today.split('-').map(Number)
  const m = Number(today.slice(5, 7))
  lines.push(`**${WD_LONG[weekday(today)]} ${m}/${d} — today's checklist**`)
  lines.push('')

  // 1. Daily
  const doneCount = list.daily.filter(e => e.status.kind === 'done').length
  if (list.daily.length) {
    lines.push(`**Daily** · ${doneCount} of ${list.daily.length} done`)
    for (const e of list.daily) {
      if (e.status.kind === 'done') {
        lines.push(`- ✓ ${taskLabel(e.task)} — ${e.status.doneBy}, ${localTime(new Date(e.status.doneAt))}`)
      } else if (e.status.kind === 'overdue') {
        lines.push(`- ${taskLabel(e.task)} — **overdue**`)
      } else {
        lines.push(`- ${taskLabel(e.task)}`)
      }
    }
  } else {
    lines.push('**Daily** · none scheduled today')
  }
  lines.push('')

  // 2. Weekly / quarterly due today
  lines.push('**Weekly and quarterly due today**')
  if (list.dueToday.length) {
    for (const e of list.dueToday) {
      if (e.status.kind === 'done') {
        lines.push(`- ✓ ${taskLabel(e.task)} — ${e.status.doneBy}, ${whenLabel(e.status.doneOn, e.status.doneAt, today)}`)
      } else if (e.task.frequency === 'quarterly') {
        const occ = (e.status as any).occ as Occurrence
        const end = e.status.kind === 'due' ? occ.end : occurrencesBetween(e.task, today, today)[0]?.end || occ.end
        lines.push(`- ${taskLabel(e.task)} — due this week, by ${shortDay(end)}`)
      } else {
        lines.push(`- ${taskLabel(e.task)} (${e.task.due_rule})`)
      }
    }
  } else {
    lines.push('- Nothing weekly or quarterly due today')
  }
  lines.push('')

  // 3. Overdue
  lines.push('**Overdue**')
  if (list.overdue.length) {
    for (const e of list.overdue) {
      const days = (e.status as any).days as number
      lines.push(`- ${taskLabel(e.task)} — **${plural(days, 'day')} overdue** (${overdueDetail(e)})`)
    }
  } else {
    lines.push('- Nothing overdue')
  }
  lines.push('')

  // 4. Expiring equipment
  lines.push(`**Equipment expiring in the next ${EXPIRY_WINDOW_DAYS} days**`)
  if (list.expiring.length) {
    for (const x of list.expiring) lines.push(`- ${expiryPhrase(x.daysLeft, x.noDate, x.needsDate)} — ${equipmentLine(x.eq)}`)
  } else {
    lines.push(`- Nothing expiring in the next ${EXPIRY_WINDOW_DAYS} days`)
  }
  lines.push('')
  lines.push('Tell me when something is done ("checked the carts") or when an item is swapped ("ECMO 2 oxygenator swapped, tag 5520, exp 6/30/27").')
  return lines.join('\n')
}

// ── Database ───────────────────────────────────────────────────
export class TaskSetupError extends Error {}

export function setupCheck(error: any) {
  if (!error) return
  const msg = String(error.message || error)
  if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(msg)) {
    throw new TaskSetupError('The daily task tables are not in the database yet. Run supabase-daily-tasks.sql in the Supabase SQL Editor.')
  }
  throw new Error(msg)
}

export interface GroupState { tasks: Task[]; lastDone: Record<string, LastDone>; equipment: Equipment[] }

export async function loadGroupState(groupId: string): Promise<GroupState> {
  if (!hasServiceKey) {
    throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel (Project → Settings → Environment Variables), then a redeploy.')
  }
  const [t, l, e] = await Promise.all([
    tasksDb.from('daily_tasks').select('*').eq('group_id', groupId).eq('active', true),
    tasksDb.from('task_last_done').select('task_id, completed_at, completed_on, done_by_name').eq('group_id', groupId),
    tasksDb.from('equipment_items').select('*').eq('group_id', groupId).order('location').order('item').limit(1000),
  ])
  setupCheck(t.error); setupCheck(l.error); setupCheck(e.error)
  const lastDone: Record<string, LastDone> = {}
  for (const r of (l.data || []) as LastDone[]) lastDone[r.task_id] = r
  return { tasks: (t.data || []) as Task[], lastDone, equipment: (e.data || []) as Equipment[] }
}

/** Action 1 — today's list. */
export async function getTodayList(groupId: string, now = new Date()) {
  const state = await loadGroupState(groupId)
  const today = localDate(now)
  const list = buildTodayList(state.tasks, state.lastDone, state.equipment, today)
  return { state, list, text: state.tasks.length || state.equipment.length ? formatTodayList(list) : NOT_SET_UP }
}

export const NOT_SET_UP = 'No daily tasks are set up for this department yet. An admin can add them by running supabase-daily-tasks.sql in the Supabase SQL Editor.'

/** Display name for the person logging: their COR profile name, else the part of the email before @. */
export async function resolveName(userId?: string | null, email?: string | null): Promise<string> {
  if (userId) {
    try {
      const { data } = await tasksDb.from('profiles').select('display_name').eq('user_id', userId).maybeSingle()
      if (data?.display_name) return data.display_name
    } catch { /* fall through */ }
  }
  const raw = (email || '').split('@')[0] || 'Unknown'
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export interface MarkDoneInput {
  groupId: string
  taskCodes: string[]
  doneByName: string        // who did it
  doneByUserId?: string | null
  loggedByEmail?: string | null
  completedAt?: Date        // default: now
  note?: string | null
}

/** Action 2 — mark task(s) done. Returns a ready-to-send reply. */
export async function markTasksDone(input: MarkDoneInput, now = new Date()): Promise<string> {
  const state = await loadGroupState(input.groupId)
  const byCode: Record<string, Task> = {}
  for (const t of state.tasks) byCode[t.task_code.toUpperCase()] = t

  const when = input.completedAt || now
  if (when.getTime() > now.getTime() + 5 * 60000) return "I can't log a task at a time that hasn't happened yet."
  if (now.getTime() - when.getTime() > 14 * 86400000) return 'I can only log tasks from the last 14 days. Older entries need to be added by an admin in Supabase.'
  const whenDay = localDate(when)

  const unknown: string[] = []
  const already: string[] = []
  const rows: any[] = []
  const logged: Task[] = []
  for (const raw of input.taskCodes) {
    const code = normalizeCode(raw)
    const task = code ? byCode[code] : undefined
    if (!task) { unknown.push(raw); continue }
    if (logged.some(t => t.id === task.id)) continue
    const last = state.lastDone[task.id]
    if (last && last.completed_on === whenDay) {
      already.push(`${taskLabel(task)} was already logged ${whenDay === localDate(now) ? 'today' : shortDay(whenDay)} by ${last.done_by_name} (${localTime(new Date(last.completed_at))})`)
      continue
    }
    rows.push({
      group_id: input.groupId, task_id: task.id, task_code: task.task_code,
      completed_at: when.toISOString(), completed_on: whenDay,
      done_by_name: input.doneByName, done_by_user_id: input.doneByUserId || null,
      logged_by_email: input.loggedByEmail || null, note: input.note || null,
    })
    logged.push(task)
  }

  if (rows.length) {
    const { error } = await tasksDb.from('task_completions').insert(rows)
    setupCheck(error)
    // A task with an equipment list ("checked the carts") checks every item in it for that day
    const cats = logged.map(t => t.equipment_category).filter(Boolean) as string[]
    if (cats.length) {
      const itemRows = state.equipment
        .filter(e => cats.some(c => c.toLowerCase() === (e.category || '').toLowerCase()))
        .map(e => ({ group_id: input.groupId, equipment_id: e.id, checked_on: whenDay, checked_at: when.toISOString(), checked_by_name: input.doneByName, logged_by_email: input.loggedByEmail || null }))
      if (itemRows.length) await tasksDb.from('equipment_checks').upsert(itemRows, { onConflict: 'equipment_id,checked_on', ignoreDuplicates: true }) // table may not exist yet — fine
    }
  }

  const out: string[] = []
  if (logged.length) {
    const whenText = whenDay === localDate(now) ? localTime(when) : `${shortDay(whenDay)} ${localTime(when)}`
    out.push(`Logged ${logged.map(t => `**${taskLabel(t)}**`).join(', ')} — done by ${input.doneByName}, ${whenText}.`)
    // Heads-up when a weekly/quarterly task wasn't due and this log won't count toward its next due date
    for (const t of logged) {
      if (t.frequency === 'daily') continue
      const before = taskStatus(t, state.lastDone[t.id] || null, localDate(now))
      if (before.kind === 'due' || before.kind === 'overdue') continue
      const nd = nextDue(t, localDate(now))
      const ndOcc = nd ? occurrencesBetween(t, nd, nd)[0] : null
      if (nd && ndOcc && whenDay < ndOcc.countFrom) out.push(`${t.name} is next due ${shortDay(nd)}.`)
    }
  }
  for (const a of already) out.push(`${a}.`)
  if (unknown.length) {
    const names = [...state.tasks].sort((a, b) => a.sort_order - b.sort_order).map(t => t.name).join(', ')
    out.push(`I couldn't match that to a task on the list. Tasks are: ${names}.`)
  }

  if (logged.length) {
    const refreshed = await getTodayList(input.groupId, now)
    const open = openItems(refreshed.list)
    out.push('')
    out.push(open.length
      ? `Still open today: ${open.map(e => `${taskLabel(e.task)}${e.status.kind === 'overdue' ? ' (overdue)' : ''}`).join(', ')}.`
      : "That's everything on today's list.")
    out.push('Say "undo" if that was logged by mistake.')
  }
  return out.join('\n')
}

/** Undo — remove this person's most recent log (optionally for one task) from the last 24 hours. */
export async function undoLastCompletion(groupId: string, loggedByEmail: string | null | undefined, taskCode?: string | null): Promise<string> {
  if (!hasServiceKey) throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel.')
  if (!loggedByEmail) return 'I can only undo entries you logged yourself.'
  let q = tasksDb.from('task_completions')
    .select('id, task_id, task_code, done_by_name, completed_at')
    .eq('group_id', groupId)
    .ilike('logged_by_email', loggedByEmail)
    .gte('created_at', new Date(Date.now() - 86400000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
  const code = taskCode ? normalizeCode(taskCode) : null
  if (code) q = q.eq('task_code', code)
  const { data, error } = await q
  setupCheck(error)
  const row = (data || [])[0]
  if (!row) return code ? `I don't see a ${code} entry you logged in the last 24 hours.` : "I don't see anything you logged in the last 24 hours."
  const { error: delErr } = await tasksDb.from('task_completions').delete().eq('id', row.id)
  setupCheck(delErr)
  await clearItemChecksFrom(groupId, row.completed_at, loggedByEmail)
  const { data: t } = await tasksDb.from('daily_tasks').select('name').eq('id', row.task_id).maybeSingle()
  return `Removed the log for **${t?.name || row.task_code}** (${row.done_by_name}, ${localTime(new Date(row.completed_at))}).`
}

export interface EquipmentChange {
  id?: string | null          // existing row to update; omit to add a new item
  category?: string | null    // ECMO / Cart / Liver — which task dropdown it belongs to
  does_not_expire?: boolean | null // true/false switches "doesn't expire"; null = leave as is
  location?: string | null
  item?: string | null
  tag?: string | null
  expiration_date?: string | null
  notes?: string | null
}

const norm = (s?: string | null) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Action 3 — update equipment (new tag / expiration when swapped) or add new items. */
export async function updateEquipment(groupId: string, changes: EquipmentChange[], updatedBy: string, canAdd = true): Promise<string> {
  const state = await loadGroupState(groupId)
  const byId: Record<string, Equipment> = {}
  for (const e of state.equipment) byId[e.id] = e
  const byKey: Record<string, Equipment> = {}
  for (const e of state.equipment) byKey[`${norm(e.location)}|${norm(e.item)}`] = e

  const updatedLines: string[] = []
  const addedLines: string[] = []
  const problems: string[] = []
  const nowIso = new Date().toISOString()

  for (const c of changes) {
    if (c.expiration_date && !isValidDate(c.expiration_date)) {
      problems.push(`"${c.expiration_date}" isn't a date I can use for ${[c.location, c.item].filter(Boolean).join(' · ') || 'that item'} — please give it as month/day/year.`)
      continue
    }
    const existing = (c.id && byId[c.id]) || byKey[`${norm(c.location)}|${norm(c.item)}`]
    if (existing) {
      const patch: any = { updated_by: updatedBy, updated_at: nowIso }
      const diffs: string[] = []
      // '' clears a tag or note (card editor); null leaves it alone (chat)
      if (c.tag != null && (c.tag || null) !== (existing.tag || null)) { patch.tag = c.tag || null; diffs.push(`tag ${existing.tag || '—'} → ${c.tag || '—'}`) }
      if (c.expiration_date && c.expiration_date !== existing.expiration_date) {
        patch.expiration_date = c.expiration_date
        diffs.push(`exp ${existing.expiration_date ? mdy(existing.expiration_date) : '—'} → ${mdy(c.expiration_date)}`)
      }
      if (c.notes != null && (c.notes || null) !== (existing.notes || null)) { patch.notes = c.notes || null; diffs.push(c.notes ? 'note updated' : 'note cleared') }
      if (c.category && c.category !== existing.category) { patch.category = c.category; diffs.push(`now under ${c.category}`) }
      if (c.does_not_expire != null && !!c.does_not_expire !== !!existing.does_not_expire) {
        patch.does_not_expire = !!c.does_not_expire
        if (c.does_not_expire) patch.expiration_date = null
        diffs.push(c.does_not_expire ? 'marked as doesn\'t expire' : 'expires again')
      }
      if (!diffs.length) { updatedLines.push(`${existing.location} · ${existing.item} — no change (already tag ${existing.tag || '—'}, exp ${existing.expiration_date ? mdy(existing.expiration_date) : '—'})`); continue }
      const { error } = await tasksDb.from('equipment_items').update(patch).eq('id', existing.id).eq('group_id', groupId)
      setupCheck(error)
      updatedLines.push(`${existing.location} · ${existing.item} — ${diffs.join('; ')}`)
    } else {
      if (!canAdd) { if (!problems.includes(ADD_REMOVE_DENIED)) problems.push(ADD_REMOVE_DENIED); continue }
      if (!c.location || !c.item) { problems.push('To add a new item I need its location and what it is.'); continue }
      const row: any = {
        group_id: groupId, location: c.location.trim(), item: c.item.trim(),
        tag: c.tag || null, expiration_date: c.expiration_date || null, notes: c.notes || null,
        updated_by: updatedBy, updated_at: nowIso,
      }
      if (c.category) {
        row.category = c.category
        const orders = Object.values(byKey).filter(e => (e.category || '').toLowerCase() === c.category!.toLowerCase()).map(e => e.sort_order ?? 0)
        if (orders.some(o => o > 0)) row.sort_order = Math.max(...orders) + 10   // new item goes to the end of the list
      }
      if (c.does_not_expire) { row.does_not_expire = true; row.expiration_date = null }
      const { data, error } = await tasksDb.from('equipment_items').insert(row).select('*').single()
      setupCheck(error)
      if (data) byKey[`${norm(row.location)}|${norm(row.item)}`] = data as Equipment
      addedLines.push(equipmentLine(row as any))
    }
  }

  const out: string[] = []
  if (updatedLines.length) {
    out.push(updatedLines.length === 1 ? `Updated ${updatedLines[0]}.` : `**Updated ${updatedLines.length} items**`)
    if (updatedLines.length > 1) for (const l of updatedLines.slice(0, 40)) out.push(`- ${l}`)
  }
  if (addedLines.length) {
    if (out.length) out.push('')
    out.push(addedLines.length === 1 ? `Added ${addedLines[0]} to the equipment list.` : `**Added ${addedLines.length} items to the equipment list**`)
    if (addedLines.length > 1) for (const l of addedLines.slice(0, 60)) out.push(`- ${l}`)
    if (addedLines.length > 60) out.push(`- …and ${addedLines.length - 60} more`)
  }
  for (const p of problems) out.push(p)
  if (!out.length) out.push('Nothing to change.')
  out.push(`Logged as ${updatedBy}.`)
  return out.join('\n')
}

/** Look up equipment (all, or matching a word like "ECMO 2" / "oxygenator"). */
export function formatEquipment(equipment: Equipment[], search?: string | null, today = localDate(new Date())): string {
  const words = norm(search).split(' ').filter(Boolean)
  const rows = equipment
    .filter(e => !words.length || words.every(w => norm(`${e.category || ''} ${e.location} ${e.item} ${e.tag || ''}`).includes(w)))
    .sort((a, b) => a.location.localeCompare(b.location) || a.item.localeCompare(b.item))
  if (!equipment.length) return 'The equipment list is empty. Paste your equipment check (location, item, tag, expiration) and I\'ll load it.'
  if (!rows.length) return `Nothing on the equipment list matches "${search}".`
  const out = [`**Equipment${words.length ? ` matching "${search}"` : ''}** · ${plural(rows.length, 'item')}`]
  for (const e of rows.slice(0, 80)) {
    const d = expDate(e) ? diffDays(expDate(e)!, today) : null
    const flag = e.does_not_expire ? ' — doesn\'t expire' : d == null ? (noDateFlag(e.category) === 'expired' ? ' — **EXPIRED (no expiration date)**' : noDateFlag(e.category) === 'needs-date' ? ' — **no expiration date**' : '') : d < 0 ? ' — **EXPIRED**' : d <= EXPIRY_WINDOW_DAYS ? ` — ${d === 0 ? '**expires today**' : `expires in ${plural(d, 'day')}`}` : ''
    out.push(`- ${equipmentLine(e)}${flag}`)
  }
  if (rows.length > 80) out.push(`- …and ${rows.length - 80} more — narrow it down (e.g. "show ECMO equipment")`)
  return out.join('\n')
}

/** 'd3', 'D 03', 'w-1' → 'D-03', 'W-01'. */
export function normalizeCode(raw: string): string | null {
  const m = String(raw).trim().match(/^([DWQ])\s*-?\s*0*(\d{1,2})$/i)
  return m ? `${m[1].toUpperCase()}-${pad2(Number(m[2]))}` : null
}

// ── Checklist card (tap-to-check UI in chat) ───────────────────
// Everything the card needs, already worded — the card just draws it.
export interface CardTask {
  code: string                      // internal id for the tap action (never shown)
  name: string
  frequency: Frequency
  status: 'done' | 'due' | 'overdue'
  caption: string                   // small grey line under the name
  daysOverdue: number
  doneBy: string | null
  mine: boolean                     // done today and logged by this user → they can uncheck it
  equipment?: CardEquipGroup        // tasks like Check ECMOs open a dropdown of their equipment
}
export interface CardEquip { id: string; location: string; item: string; tag: string | null; expires: string | null; daysLeft: number; noDate?: boolean; needsDate?: boolean }
export interface CardEquipItem {
  id: string
  item: string
  location: string                  // CTICU, PICU, OR carts
  notes: string | null              // e.g. Expiration is for cannulas
  tag: string | null
  expiration: string | null         // YYYY-MM-DD, for the date picker
  expires: string | null            // '3/31/27', for display
  daysLeft: number | null
  expiredNoDate: boolean            // cart with no date → treated as expired
  noExpiry: boolean                 // switched to "doesn't expire"
  needsDate: boolean                // inventory with no date yet — flagged "Needs date"
  checked: { by: string; time: string; mine: boolean } | null  // checked today (per-item checkbox)
}

// ── Per-item checks (equipment_checks: one row per item per day) ──
export interface ItemCheck { equipment_id: string; checked_at: string; checked_by_name: string; logged_by_email: string | null }
export const AUTO_NOTE = 'All items checked' // task completion written when the last item in its list is checked
export interface CardEquipGroup {
  category: string                  // 'ECMO'
  noun: string                      // 'circuit'
  plural: string                    // 'circuits'
  showTag: boolean                  // carts have tags; circuits don't
  location: string                  // location saved on new items ('ECMO', 'Carts', 'Liver set up')
  byLocation: boolean               // show CTICU / PICU headings in the dropdown
  checkable: boolean                // items get a daily checkbox (false for Inventory — expiration tracking only)
  items: CardEquipItem[]
}

/** Inventory: things that expire but aren't part of any daily check. Same master list (equipment_items), category 'Inventory'. */
export const INVENTORY = 'Inventory'
export function isInventory(category: string | null | undefined): boolean { return (category || '').toLowerCase() === 'inventory' }

// How each equipment group is worded in the dropdown. Unknown groups get generic wording.
// byLocation: the dropdown shows CTICU / PICU headings; otherwise one list in sort_order
type EquipKind = { noun: string; plural: string; showTag: boolean; location: string; byLocation: boolean; checkable: boolean; bySoonest?: boolean }
const EQUIP_KINDS: Record<string, EquipKind> = { // no-date rule: noDateMeansExpired()
  ecmo:      { noun: 'circuit', plural: 'circuits', showTag: false, location: 'ECMO',         byLocation: true,  checkable: true },
  cart:      { noun: 'cart',    plural: 'carts',    showTag: true,  location: 'Carts',        byLocation: false, checkable: true },
  liver:     { noun: 'item',    plural: 'items',    showTag: false, location: 'Liver set up', byLocation: false, checkable: true },
  inventory: { noun: 'item',    plural: 'items',    showTag: false, location: INVENTORY,      byLocation: false, checkable: false, bySoonest: true },
}
export function equipKind(category: string): EquipKind {
  return EQUIP_KINDS[category.toLowerCase()] || { noun: 'item', plural: 'items', showTag: true, location: category, byLocation: false, checkable: true }
}

export function buildEquipGroup(category: string, equipment: Equipment[], today: string, checks: ItemCheck[] = [], myEmail?: string | null): CardEquipGroup {
  const me = (myEmail || '').toLowerCase()
  const checkOf = new Map(checks.map(c => [c.equipment_id, c]))
  const kind = equipKind(category)
  const inGroup = equipment.filter(e => (e.category || '').toLowerCase() === category.toLowerCase())
  const ord = (e: Equipment) => e.sort_order ?? 1e9
  // With headings, a location's place is set by its first item, so a new item never starts a second "CTICU" heading
  const locRank: Record<string, number> = {}
  for (const e of inGroup) locRank[e.location] = Math.min(locRank[e.location] ?? 1e9, ord(e))
  const byName = (a: Equipment, b: Equipment) => a.item.localeCompare(b.item, undefined, { numeric: true })
  // Inventory: soonest expiration first; no date, then "doesn't expire", at the bottom
  const soon = (e: Equipment) => expDate(e) ? diffDays(expDate(e)!, today) : e.does_not_expire ? 1e9 : -1e6 // missing date = top (needs attention)
  const sorted = [...inGroup].sort((a, b) => kind.bySoonest
    ? soon(a) - soon(b) || byName(a, b)
    : kind.byLocation
    ? (locRank[a.location] - locRank[b.location]) || a.location.localeCompare(b.location) || ord(a) - ord(b) || byName(a, b)
    : ord(a) - ord(b) || a.location.localeCompare(b.location) || byName(a, b))
  const items = sorted.map(e => ({
      id: e.id, item: e.item, location: e.location, notes: e.notes || null, tag: e.tag,
      expiration: expDate(e),
      expires: expDate(e) ? shortMdy(expDate(e)!) : null,
      daysLeft: expDate(e) ? diffDays(expDate(e)!, today) : null,
      expiredNoDate: missingDate(e) && !!noDateFlag(category),            // red flag: no date (cart = expired, inventory = needs date)
      needsDate: missingDate(e) && noDateFlag(category) === 'needs-date',
      noExpiry: !!e.does_not_expire,
      checked: checkOf.has(e.id) ? {
        by: checkOf.get(e.id)!.checked_by_name,
        time: localTime(new Date(checkOf.get(e.id)!.checked_at)),
        mine: !!me && (checkOf.get(e.id)!.logged_by_email || '').toLowerCase() === me,
      } : null,
    }))
  const { bySoonest: _s, ...shown } = kind
  return { category, ...shown, showTag: kind.showTag || items.some(i => !!i.tag), items }
}
export interface CardData {
  groupId?: string                  // the department this list belongs to — the card acts on it (it may not be the chat's active group)
  today: string
  dateLabel: string                 // 'Friday, Dec 11'
  daily: CardTask[]
  dueToday: CardTask[]
  overdue: CardTask[]               // weekly/quarterly still outstanding from an earlier due date
  expiring: CardEquip[]
  done: number
  total: number
  setUp: boolean
  exportHint?: boolean              // they asked to export → card shows the Excel buttons up top
  canManage: boolean                // owner/admin → may add and remove equipment (everyone may edit)
  itemChecks: boolean               // equipment_checks table exists → each item has its own checkbox
  inventory: CardEquipGroup         // things that expire but aren't checked daily (own section on the card)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function buildCardData(list: TodayList, todayLogs: { task_id: string; logged_by_email: string | null }[], myEmail: string | null | undefined, setUp = true, equipment: Equipment[] = [], canManage = false, checks: ItemCheck[] = [], itemChecks = false): CardData {
  const { today } = list
  const me = (myEmail || '').toLowerCase()
  const myToday = new Set(todayLogs.filter(l => me && (l.logged_by_email || '').toLowerCase() === me).map(l => l.task_id))

  const toCard = (e: ListEntry): CardTask => {
    const card = toCardBase(e)
    return e.task.equipment_category ? { ...card, equipment: buildEquipGroup(e.task.equipment_category, equipment, today, checks, myEmail) } : card
  }
  const toCardBase = (e: ListEntry): CardTask => {
    const st = e.status
    const base = { code: e.task.task_code, name: e.task.name, frequency: e.task.frequency, daysOverdue: 0, doneBy: null as string | null, mine: false }
    if (st.kind === 'done') {
      return { ...base, status: 'done', doneBy: st.doneBy, mine: st.doneOn === today && myToday.has(e.task.id), caption: `${st.doneBy} · ${whenLabel(st.doneOn, st.doneAt, today)}` }
    }
    if (st.kind === 'overdue') {
      const last = e.last ? `last done ${shortDay(e.last.completed_on)}` : 'not logged yet'
      const caption = e.task.frequency === 'daily' ? cap(last)
        : e.task.frequency === 'quarterly' ? `Was due week of ${shortDay(st.occ.start)} · ${last}`
        : `Was due ${shortDay(st.occ.start)} · ${last}`
      return { ...base, status: 'overdue', daysOverdue: st.days, caption }
    }
    const occ = st.kind === 'due' ? st.occ : null
    const caption = e.task.frequency === 'daily' ? ''
      : e.task.frequency === 'quarterly' ? `Quarterly · this week, by ${occ ? shortDay(occ.end) : ''}`
      : `Weekly · ${e.task.due_rule}`
    return { ...base, status: 'due', caption }
  }

  const daily = list.daily.map(toCard)
  const dueToday = list.dueToday.map(toCard)
  const shown = new Set([...list.daily, ...list.dueToday].map(e => e.task.id))
  const overdue = list.overdue.filter(e => !shown.has(e.task.id)).map(toCard)
  const all = [...daily, ...dueToday, ...overdue]
  const [, m, d] = today.split('-').map(Number)

  return {
    today,
    dateLabel: `${WD_LONG[weekday(today)]}, ${MONTHS[m - 1]} ${d}`,
    daily, dueToday, overdue,
    expiring: list.expiring.map(x => ({ id: x.eq.id, location: x.eq.location, item: x.eq.item, tag: x.eq.tag, expires: x.eq.expiration_date ? shortMdy(x.eq.expiration_date) : null, daysLeft: x.daysLeft, noDate: !!x.noDate, needsDate: !!x.needsDate })),
    done: all.filter(t => t.status === 'done').length,
    total: all.length,
    setUp,
    canManage,
    itemChecks,
    inventory: buildEquipGroup(INVENTORY, equipment, today),
  }
}
function cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1) }
/** '12/8/26' — compact date for the card */
function shortMdy(s: string): string { const [y, m, d] = s.split('-').map(Number); return `${m}/${d}/${String(y).slice(2)}` }

export interface Who { userId?: string | null; email?: string | null }

/** Owners and admins of the group (and the platform owner) may add and remove equipment. Everyone may edit. */
export async function canManageEquipment(groupId: string, who: Who): Promise<boolean> {
  const email = (who.email || '').toLowerCase()
  if (email === SUPER_OWNER) return true
  const rows: any[] = []
  if (who.userId) {
    const { data } = await tasksDb.from('group_members').select('role').eq('group_id', groupId).eq('user_id', who.userId)
    rows.push(...(data || []))
  }
  if (email) {
    const { data } = await tasksDb.from('group_members').select('role').eq('group_id', groupId).ilike('email', email)
    rows.push(...(data || []))
  }
  return rows.some(r => r.role === 'owner' || r.role === 'admin')
}

/** Card data + plain-text version for a group, as seen by one user (so they can uncheck their own taps). */
export async function getChecklist(groupId: string, who: Who = {}, now = new Date()): Promise<{ card: CardData; text: string }> {
  const [{ state, list, text }, manage] = await Promise.all([getTodayList(groupId, now), canManageEquipment(groupId, who)])
  const [{ data, error }, checksQ] = await Promise.all([
    tasksDb.from('task_completions').select('task_id, logged_by_email').eq('group_id', groupId).eq('completed_on', list.today),
    tasksDb.from('equipment_checks').select('equipment_id, checked_at, checked_by_name, logged_by_email').eq('group_id', groupId).eq('checked_on', list.today),
  ])
  setupCheck(error)
  const itemChecks = !checksQ.error
  return {
    card: { ...buildCardData(list, (data || []) as any[], who.email, state.tasks.length > 0 || state.equipment.length > 0, state.equipment, manage,
      (checksQ.data || []) as ItemCheck[], itemChecks), groupId: String(groupId) },
    text,
  }
}

/**
 * Which department's checklist a chat message is about. The chat's active group wins when it has a checklist.
 * Otherwise (group still loading on the phone, or the owner is viewing a hospital without one) use the person's
 * only department that has a checklist — e.g. UC Davis. Returns the active group unchanged when that's ambiguous.
 */
export async function resolveTaskGroup(groupId: string | null | undefined, who: Who): Promise<string | null> {
  const active = groupId ? String(groupId) : null
  if (!hasServiceKey) return active
  const hasList = async (ids: string[]) => {
    if (!ids.length) return [] as string[]
    const { data, error } = await tasksDb.from('daily_tasks').select('group_id').in('group_id', ids).eq('active', true).limit(500)
    if (error) throw new Error(`daily_tasks lookup: ${error.message}`)
    return Array.from(new Set(((data || []) as any[]).map(r => String(r.group_id))))
  }
  if (active && (await hasList([active])).length) return active
  let mine: string[] = []
  if ((who.email || '').toLowerCase() === SUPER_OWNER) {
    const { data, error } = await tasksDb.from('daily_tasks').select('group_id').eq('active', true).limit(500)
    if (error) throw new Error(`daily_tasks lookup: ${error.message}`)
    mine = Array.from(new Set(((data || []) as any[]).map(r => String(r.group_id))))
  } else if (who.userId) {
    const { data, error } = await tasksDb.from('group_members').select('group_id').eq('user_id', who.userId)
    if (error) throw new Error(`group_members lookup: ${error.message}`)
    mine = await hasList(((data || []) as any[]).map(r => String(r.group_id)))
  }
  return mine.length === 1 ? mine[0] : active
}
export async function getCardData(groupId: string, who: Who = {}, now = new Date()): Promise<CardData> {
  return (await getChecklist(groupId, who, now)).card
}

export const ADD_REMOVE_DENIED = 'Only owners and admins can add or remove equipment. You can still edit dates, tags and notes.'

/** Uncheck — remove today's log of a task, only if this user logged it. */
export async function uncheckTask(groupId: string, taskCode: string, userEmail: string | null | undefined, now = new Date()): Promise<string> {
  if (!hasServiceKey) throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel.')
  if (!userEmail) return 'Sign in to uncheck a task.'
  const code = normalizeCode(taskCode)
  const { data: task, error: tErr } = await tasksDb.from('daily_tasks').select('id, name').eq('group_id', groupId).eq('task_code', code || '').maybeSingle()
  setupCheck(tErr)
  if (!task) return 'That task is not on the list.'
  const { data: rows, error } = await tasksDb.from('task_completions')
    .select('id, logged_by_email, done_by_name, completed_at')
    .eq('task_id', task.id)
    .eq('completed_on', localDate(now))
    .order('completed_at', { ascending: false })
  setupCheck(error)
  const mine = (rows || []).find((r: any) => (r.logged_by_email || '').toLowerCase() === userEmail.toLowerCase())
  if (!mine) {
    const other = (rows || [])[0] as any
    return other ? `${task.name} was checked off by ${other.done_by_name}. Only they can uncheck it.` : `${task.name} isn't checked off today.`
  }
  const { error: delErr } = await tasksDb.from('task_completions').delete().eq('id', (mine as any).id)
  setupCheck(delErr)
  await clearItemChecksFrom(groupId, (mine as any).completed_at, userEmail)
  return `Unchecked ${task.name}.`
}

/** Undoing a whole-task log ("checked the carts") also clears the item checks it made (same person, same moment). */
async function clearItemChecksFrom(groupId: string, completedAt: string | null | undefined, email: string) {
  if (!completedAt) return
  await tasksDb.from('equipment_checks').delete().eq('group_id', groupId).eq('checked_at', new Date(completedAt).toISOString()).ilike('logged_by_email', email) // table may not exist yet — fine
}

/** Remove an item from the equipment list (retired circuit, added by mistake). */
export async function removeEquipment(groupId: string, id: string): Promise<string> {
  if (!hasServiceKey) throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel.')
  const { data: row, error } = await tasksDb.from('equipment_items').select('id, location, item').eq('group_id', groupId).eq('id', id).maybeSingle()
  setupCheck(error)
  if (!row) return 'That item is no longer on the list.'
  const { error: delErr } = await tasksDb.from('equipment_items').delete().eq('id', id).eq('group_id', groupId)
  setupCheck(delErr)
  return `Removed ${row.item} from the equipment list.`
}

/** Check one item for today. When it's the last unchecked item in its list, the task completes itself. */
export async function checkItem(groupId: string, equipmentId: string, byName: string, who: Who, now = new Date()): Promise<{ ok: boolean; message: string }> {
  if (!hasServiceKey) throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel.')
  const today = localDate(now)
  const { data: eq, error: eqErr } = await tasksDb.from('equipment_items').select('id, item, category').eq('group_id', groupId).eq('id', equipmentId).maybeSingle()
  setupCheck(eqErr)
  if (!eq) return { ok: false, message: 'That item is no longer on the list.' }
  const { error } = await tasksDb.from('equipment_checks').insert({
    group_id: groupId, equipment_id: equipmentId, checked_on: today, checked_at: now.toISOString(), checked_by_name: byName, logged_by_email: who.email || null,
  })
  if (error) {
    if (error.code === '23505') return { ok: false, message: `${eq.item} was already checked today.` }
    setupCheck(error)
  }
  await completeIfAllChecked(groupId, eq.category, byName, who, now)
  return { ok: true, message: `Checked ${eq.item}.` }
}

/** Uncheck one item (only the person who checked it). The task is no longer complete, so its automatic completion goes. */
export async function uncheckItem(groupId: string, equipmentId: string, who: Who, now = new Date()): Promise<{ ok: boolean; message: string }> {
  if (!hasServiceKey) throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel.')
  const today = localDate(now)
  const [{ data: eq }, { data: rows, error }] = await Promise.all([
    tasksDb.from('equipment_items').select('id, item, category').eq('group_id', groupId).eq('id', equipmentId).maybeSingle(),
    tasksDb.from('equipment_checks').select('id, checked_by_name, logged_by_email').eq('group_id', groupId).eq('equipment_id', equipmentId).eq('checked_on', today),
  ])
  setupCheck(error)
  const row = (rows || [])[0] as any
  const name = (eq as any)?.item || 'That item'
  if (!row) return { ok: false, message: `${name} isn't checked today.` }
  if ((row.logged_by_email || '').toLowerCase() !== (who.email || '').toLowerCase()) {
    return { ok: false, message: `${name} was checked by ${row.checked_by_name}. Only they can uncheck it.` }
  }
  const { error: delErr } = await tasksDb.from('equipment_checks').delete().eq('id', row.id)
  setupCheck(delErr)
  if ((eq as any)?.category) {
    const { data: tasks } = await tasksDb.from('daily_tasks').select('id').eq('group_id', groupId).ilike('equipment_category', (eq as any).category)
    for (const t of (tasks || []) as any[]) {
      await tasksDb.from('task_completions').delete().eq('task_id', t.id).eq('completed_on', today).eq('note', AUTO_NOTE)
    }
  }
  return { ok: true, message: `Unchecked ${name}.` }
}

async function completeIfAllChecked(groupId: string, category: string | null, byName: string, who: Who, now: Date) {
  if (!category) return
  const today = localDate(now)
  const [{ data: items }, { data: checks }, { data: tasks }] = await Promise.all([
    tasksDb.from('equipment_items').select('id').eq('group_id', groupId).ilike('category', category),
    tasksDb.from('equipment_checks').select('equipment_id').eq('group_id', groupId).eq('checked_on', today),
    tasksDb.from('daily_tasks').select('id, task_code').eq('group_id', groupId).eq('active', true).ilike('equipment_category', category),
  ])
  const checked = new Set(((checks || []) as any[]).map(c => c.equipment_id))
  if (!items?.length || !(items as any[]).every(i => checked.has(i.id))) return
  for (const t of (tasks || []) as any[]) {
    const { data: done } = await tasksDb.from('task_completions').select('id').eq('task_id', t.id).eq('completed_on', today).limit(1)
    if (done && done.length) continue
    const { error } = await tasksDb.from('task_completions').insert({
      group_id: groupId, task_id: t.id, task_code: t.task_code, completed_at: now.toISOString(), completed_on: today,
      done_by_name: byName, done_by_user_id: who.userId || null, logged_by_email: who.email || null, note: AUTO_NOTE,
    })
    setupCheck(error)
  }
}
