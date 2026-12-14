// COR Daily Task Assistant — Excel export.
// Builds the same workbook the department kept by hand (Daily log, Expiration dates, Equipment, Pump cleaning),
// filled from COR's live data, plus a Completion log tab for audits.
// COR is the master list; this file is a report — editing it does not change COR.

import ExcelJS from 'exceljs'
import {
  tasksDb, hasServiceKey, setupCheck, TaskSetupError, loadGroupState, localDate, localTime, addDays, diffDays, noDateMeansExpired,
  weekday, isValidDate, occurrencesBetween, firstFullWeekStart, equipmentOrder, type Task, type Equipment, INVENTORY, isInventory,
} from './dailyTasks'

export interface CompletionRow {
  task_id: string
  task_code: string
  completed_at: string
  completed_on: string
  done_by_name: string
  logged_by_email: string | null
  note: string | null
}

export interface ExportInput {
  groupName: string
  month: string           // 'YYYY-MM'
  today: string           // department-local date the file was made
  madeAt: Date
  tasks: Task[]
  completions: CompletionRow[]   // the month ±7 days (daily/weekly) + ~7 months either side for quarterly tasks
  equipment: Equipment[]
  itemChecks?: ItemCheckRow[]    // per-item checks this month (absent if the equipment_checks table isn't set up)
}

export interface ItemCheckRow { equipment_id: string; checked_on: string; checked_at: string; checked_by_name: string; logged_by_email: string | null }

// ── Look (matches the hand-made workbook) ──────────────────────
const FILL_HEADER = 'FFF3F3F3'
const FILL_EXPIRED = 'FFFAD6D6'   // also: missed task
const FILL_SOON = 'FFF7D8CB'
const FILL_CHECK = 'FFF9DCA4'
const FILL_DONE = 'FFCAEAC7'
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function fill(cell: ExcelJS.Cell, argb: string) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }
}
function font(row: ExcelJS.Row, opts: Partial<ExcelJS.Font> = {}) {
  row.eachCell({ includeEmpty: true }, c => { c.font = { name: 'Calibri', size: 10, ...opts } })
}
function headerRow(ws: ExcelJS.Worksheet, values: (string | null)[]) {
  const row = ws.addRow(values)
  font(row)
  row.eachCell((c, col) => { if (values[col - 1] != null) fill(c, FILL_HEADER) })
  return row
}
/** Excel stores dates as real dates; build one at UTC midnight so it shows the same day everywhere. */
function xlDate(s: string): Date { return new Date(s + 'T00:00:00Z') }
function shortName(name: string): string { return (name || '').trim().split(/\s+/)[0].slice(0, 12) }
function mdShort(s: string): string { const [, m, d] = s.split('-').map(Number); return `${m}/${d}` }

export function equipStatus(e: Equipment, today: string): { status: string; daysLeft: number | null } {
  if (e.does_not_expire) return { status: 'No expiration', daysLeft: null }
  if (isValidDate(e.expiration_date)) {
    const d = diffDays(e.expiration_date, today)
    return { status: d < 0 ? 'Expired' : d <= 30 ? 'Expiring soon' : 'OK', daysLeft: d }
  }
  if (noDateMeansExpired(e.category)) return { status: 'Expired', daysLeft: null } // a cart with no date is expired
  if (isInventory(e.category)) return { status: 'Needs date', daysLeft: null }      // inventory with no date: red flag
  // "No expiration. Check that it's made." = genuinely has no date; anything else without a date needs checking
  if (/^\s*no expiration(?!\s+yet)/i.test(e.notes || '')) return { status: 'No expiration', daysLeft: null }
  return { status: 'Needs check', daysLeft: null }
}
function statusFill(status: string): string | null {
  return status === 'Expired' || status === 'Needs date' ? FILL_EXPIRED : status === 'Expiring soon' ? FILL_SOON : status === 'Needs check' ? FILL_CHECK : null
}

// ── Load ───────────────────────────────────────────────────────
export async function loadExportInput(groupId: string, month: string, now = new Date()): Promise<ExportInput> {
  if (!hasServiceKey) throw new TaskSetupError('Daily tasks need the SUPABASE_SERVICE_ROLE_KEY environment variable in Vercel.')
  const state = await loadGroupState(groupId)
  const [y, m] = month.split('-').map(Number)
  const monthStart = `${month}-01`
  const monthEnd = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1)
  const quarterlyIds = state.tasks.filter(t => t.frequency === 'quarterly').map(t => t.id)

  const cols = 'task_id, task_code, completed_at, completed_on, done_by_name, logged_by_email, note'
  const [monthQ, yearQ, groupQ, checksQ] = await Promise.all([
    tasksDb.from('task_completions').select(cols).eq('group_id', groupId)
      .gte('completed_on', addDays(monthStart, -7)).lte('completed_on', addDays(monthEnd, 13))
      .order('completed_at', { ascending: true }).range(0, 4999),
    quarterlyIds.length
      ? tasksDb.from('task_completions').select(cols).eq('group_id', groupId).in('task_id', quarterlyIds)
          .gte('completed_on', addDays(monthStart, -220)).lte('completed_on', addDays(monthStart, 220)).order('completed_at', { ascending: true }).range(0, 999)
      : Promise.resolve({ data: [], error: null } as any),
    tasksDb.from('groups').select('name').eq('id', groupId).maybeSingle(),
    tasksDb.from('equipment_checks').select('equipment_id, checked_on, checked_at, checked_by_name, logged_by_email').eq('group_id', groupId)
      .gte('checked_on', monthStart).lte('checked_on', monthEnd).order('checked_at', { ascending: true }).range(0, 9999),
  ])
  setupCheck(monthQ.error); setupCheck(yearQ.error)

  const seen = new Set<string>()
  const completions: CompletionRow[] = []
  for (const r of [...(monthQ.data || []), ...(yearQ.data || [])] as CompletionRow[]) {
    const key = `${r.task_id}|${r.completed_at}`
    if (!seen.has(key)) { seen.add(key); completions.push(r) }
  }
  return {
    groupName: (groupQ.data as any)?.name || 'Perfusion',
    month, today: localDate(now), madeAt: now,
    tasks: state.tasks, completions, equipment: state.equipment,
    itemChecks: checksQ.error ? undefined : (checksQ.data || []) as ItemCheckRow[],
  }
}

// ── Build ──────────────────────────────────────────────────────
export async function buildChecklistWorkbook(input: ExportInput): Promise<Buffer> {
  const { month, today, tasks, completions, equipment } = input
  const [y, m] = month.split('-').map(Number)
  const monthStart = `${month}-01`
  const daysInMonth = diffDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, monthStart)
  const made = `${localDate(input.madeAt).replace(/^(\d+)-(\d+)-(\d+)$/, (_, a, b, c) => `${+b}/${+c}/${a}`)} ${localTime(input.madeAt)}`
  const byTaskDay = new Map<string, CompletionRow>() // first completion of a task on a day
  for (const c of completions) { const k = `${c.task_id}|${c.completed_on}`; if (!byTaskDay.has(k)) byTaskDay.set(k, c) }
  const ordered = [...tasks].filter(t => t.active).sort((a, b) => a.sort_order - b.sort_order || a.task_code.localeCompare(b.task_code))
  const daily = ordered.filter(t => t.frequency === 'daily')
  const weekly = ordered.filter(t => t.frequency === 'weekly')
  const quarterly = ordered.filter(t => t.frequency === 'quarterly')

  const wb = new ExcelJS.Workbook()
  wb.creator = 'COR'
  wb.created = input.madeAt

  // ── 1. Daily log ──
  const ws = wb.addWorksheet('Daily log', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] })
  const r1 = ws.addRow(['Month', xlDate(monthStart), `From COR, ${made}. ✓ = done (who, when). Red = due but not done. Grey = not scheduled that day.`])
  font(r1); r1.getCell(1).font = { name: 'Calibri', size: 10, bold: true }
  r1.getCell(2).numFmt = 'mmmm yyyy'; r1.getCell(2).alignment = { horizontal: 'left' }
  ws.addRow([])
  headerRow(ws, ['Date', 'Day', ...daily.map(t => t.name), 'Weekly task', 'Weekly done', 'Done by', 'Notes'])

  for (let i = 0; i < daysInMonth; i++) {
    const day = addDays(monthStart, i)
    const past = day < today
    const doneBy = new Set<string>()
    const notes: string[] = []

    const dailyCells = daily.map(t => {
      if (!(t.weekdays || []).includes(weekday(day))) return { v: '', f: FILL_HEADER }
      const c = byTaskDay.get(`${t.id}|${day}`)
      if (c) { doneBy.add(c.done_by_name); if (c.note) notes.push(`${t.name}: ${c.note}`); return { v: `✓ ${shortName(c.done_by_name)} ${localTime(new Date(c.completed_at))}`, f: null } }
      return { v: '', f: past && day >= t.start_date ? FILL_EXPIRED : null }
    })

    // Weekly tasks due this day: done if logged from the start of its cycle until the next cycle starts
    const dueWeekly = weekly.filter(t => (t.weekdays || []).includes(weekday(day)))
    const weeklyDone: string[] = []
    let weeklyMissed = false
    for (const t of dueWeekly) {
      const occ = occurrencesBetween(t, day, day)[0]
      const next = occurrencesBetween(t, addDays(day, 1), addDays(day, 14))[0]
      const hit = completions.find(c => c.task_id === t.id && c.completed_on >= occ.countFrom && (!next || c.completed_on < next.countFrom))
      if (hit) {
        doneBy.add(hit.done_by_name)
        if (hit.note) notes.push(`${t.name}: ${hit.note}`)
        weeklyDone.push(`✓ ${shortName(hit.done_by_name)} ${hit.completed_on === day ? localTime(new Date(hit.completed_at)) : mdShort(hit.completed_on)}`)
      } else if (past && day >= t.start_date) weeklyMissed = true
    }

    const row = ws.addRow([xlDate(day), WD[weekday(day)], ...dailyCells.map(c => c.v), dueWeekly.map(t => t.name).join(' / '), weeklyDone.join(' / '), Array.from(doneBy).join(', '), notes.join('; ')])
    font(row)
    row.getCell(1).numFmt = 'm/d'
    dailyCells.forEach((c, j) => { if (c.f) fill(row.getCell(3 + j), c.f) })
    if (dueWeekly.length && weeklyMissed && !weeklyDone.length) fill(row.getCell(3 + daily.length + 1), FILL_EXPIRED)
  }
  ws.getColumn(1).width = 9
  ws.getColumn(2).width = 14
  daily.forEach((_, j) => { ws.getColumn(3 + j).width = 19 })
  ws.getColumn(3 + daily.length).width = 16
  ws.getColumn(4 + daily.length).width = 19
  ws.getColumn(5 + daily.length).width = 34
  ws.getColumn(6 + daily.length).width = 40

  // Inventory gets its own area ("Inventory · Storage room") so it never mixes into CTICU / PICU equipment
  const area = (e: Equipment) => isInventory(e.category) ? (e.location && e.location !== INVENTORY ? `${INVENTORY} · ${e.location}` : INVENTORY) : e.location

  // ── 2. Expiration dates ──
  const ex = wb.addWorksheet('Expiration dates', { views: [{ state: 'frozen', ySplit: 3 }] })
  font(ex.addRow([`Soonest first. Expired items and inventory that needs a date are at the top; other items with no date are at the bottom as Needs check. As of ${made}.`]))
  ex.addRow([])
  headerRow(ex, ['Area', 'Item', 'Tag', 'Expires', 'Days left', 'Status'])
  const rated = equipment.map(e => ({ e, ...equipStatus(e, today) })).filter(x => x.status !== 'No expiration')
  const sortKey = (x: { status: string; daysLeft: number | null }) => x.daysLeft ?? (x.status === 'Expired' ? -99999 : x.status === 'Needs date' ? -99998 : 99999)
  rated.sort((a, b) => sortKey(a) - sortKey(b) || area(a.e).localeCompare(area(b.e)) || a.e.item.localeCompare(b.e.item, undefined, { numeric: true }))
  for (const x of rated) {
    const row = ex.addRow([area(x.e), x.e.item, x.e.tag || '', isValidDate(x.e.expiration_date) ? xlDate(x.e.expiration_date) : '', x.daysLeft ?? '', x.status])
    font(row)
    row.getCell(4).numFmt = 'm/d/yyyy'
    const f = statusFill(x.status)
    if (f) row.eachCell({ includeEmpty: true }, c => fill(c, f))
  }
  ;[20, 24, 12, 12, 10, 15].forEach((w, i) => { ex.getColumn(i + 1).width = w })

  // ── 3. Equipment (by area) ──
  const eqs = wb.addWorksheet('Equipment')
  eqs.getColumn(1).width = 3
  ;[24, 12, 12, 10, 15, 40].forEach((w, i) => { eqs.getColumn(i + 2).width = w })
  const areas = Array.from(new Set(equipment.map(area))).sort((a, b) => (a.startsWith(INVENTORY) ? 1 : 0) - (b.startsWith(INVENTORY) ? 1 : 0) || a.localeCompare(b)) // inventory last
  eqs.addRow([])
  for (const name of areas) {
    const title = eqs.addRow([null, name])
    title.getCell(2).font = { name: 'Calibri', size: 12, bold: true }
    headerRow(eqs, [null, 'Item', 'Tag', 'Expires', 'Days left', 'Status', 'Notes'])
    const items = equipment.filter(e => area(e) === name).sort(equipmentOrder)
    for (const e of items) {
      const st = equipStatus(e, today)
      const row = eqs.addRow([null, e.item, e.tag || '', isValidDate(e.expiration_date) ? xlDate(e.expiration_date) : '', st.daysLeft ?? '', st.status, e.notes || ''])
      font(row)
      row.getCell(4).numFmt = 'm/d/yyyy'
      const f = statusFill(st.status)
      if (f) for (let c = 2; c <= 7; c++) fill(row.getCell(c), f)
    }
    eqs.addRow([])
  }
  if (!areas.length) font(eqs.addRow([null, 'No equipment in COR yet.']))

  // ── 4. Pump cleaning (quarterly tasks: the cleaning weeks from 6 months before to 6 months after this month) ──
  const pc = wb.addWorksheet('Pump cleaning')
  pc.getColumn(1).width = 3
  ;[22, 12, 16, 14, 16, 22, 36].forEach((w, i) => { pc.getColumn(i + 2).width = w })
  pc.addRow([])
  if (!quarterly.length) font(pc.addRow([null, 'No quarterly tasks in COR.']))
  for (const t of quarterly) {
    const title = pc.addRow([null, t.name])
    title.getCell(2).font = { name: 'Calibri', size: 12, bold: true }
    headerRow(pc, [null, 'Quarter', 'Week of', 'Status', 'Done on', 'Done by', 'Logged by', 'Notes'])
    const months = [...(t.months && t.months.length ? t.months : [1, 4, 7, 10])].sort((a, b) => a - b)
    const cycles: { label: string; countFrom: string }[] = []
    for (let yy = y - 1; yy <= y + 1; yy++) months.forEach(mo => cycles.push({ label: `Q${Math.floor((mo - 1) / 3) + 1} ${yy}`, countFrom: `${yy}-${String(mo).padStart(2, '0')}-01` }))
    const from = addDays(monthStart, -183), to = addDays(monthStart, 183)
    cycles.forEach((cy, ci) => {
      if (cy.countFrom < from || cy.countFrom > to) return
      const [cyY, cyM] = cy.countFrom.split('-').map(Number)
      const start = firstFullWeekStart(cyY, cyM)
      const end = addDays(start, 6)
      const countFrom = cy.countFrom
      const nextFrom = cycles[ci + 1]?.countFrom || addDays(countFrom, 92)
      const hit = completions.find(c => c.task_id === t.id && c.completed_on >= countFrom && c.completed_on < nextFrom)
      const status = hit ? 'Done' : end < t.start_date ? 'Before COR' : end < today ? 'Overdue' : start <= today ? 'Due this week' : 'Upcoming'
      const row = pc.addRow([null, cy.label, xlDate(start), status, hit ? xlDate(hit.completed_on) : '', hit?.done_by_name || '', hit?.logged_by_email || '', hit?.note || ''])
      font(row)
      row.getCell(3).numFmt = 'm/d/yyyy'
      row.getCell(5).numFmt = 'm/d/yyyy'
      const f = status === 'Done' ? FILL_DONE : status === 'Overdue' ? FILL_EXPIRED : status === 'Due this week' ? FILL_CHECK : null
      if (f) for (let c = 2; c <= 8; c++) fill(row.getCell(c), f)
    })
    pc.addRow([])
  }

  // ── 5. Equipment checks (each item checked, by whom and when — only once item checks are set up) ──
  if (input.itemChecks) {
    const ec = wb.addWorksheet('Equipment checks', { views: [{ state: 'frozen', ySplit: 3 }] })
    font(ec.addRow([`Every equipment item checked in COR during ${MONTHS_LONG[m - 1]} ${y}, oldest first.`]))
    ec.addRow([])
    headerRow(ec, ['Date', 'Time', 'Area', 'Item', 'Checked by', 'Logged by'])
    const eqById = new Map(equipment.map(e => [e.id, e]))
    for (const c of input.itemChecks) {
      const e = eqById.get(c.equipment_id)
      const row = ec.addRow([xlDate(c.checked_on), localTime(new Date(c.checked_at)), e?.location || '', e?.item || '(removed item)', c.checked_by_name, c.logged_by_email || ''])
      font(row)
      row.getCell(1).numFmt = 'm/d/yyyy'
    }
    ;[11, 10, 14, 26, 18, 28].forEach((w, i) => { ec.getColumn(i + 1).width = w })
  }

  // ── 6. Completion log (every entry this month — the audit trail) ──
  const lg = wb.addWorksheet('Completion log', { views: [{ state: 'frozen', ySplit: 3 }] })
  font(lg.addRow([`Every task logged in COR during ${MONTHS_LONG[m - 1]} ${y}, oldest first.`]))
  lg.addRow([])
  headerRow(lg, ['Date', 'Time', 'Task', 'Done by', 'Logged by', 'Note'])
  const nameOf = new Map(tasks.map(t => [t.id, t.name]))
  const monthEnd = addDays(monthStart, daysInMonth - 1)
  for (const c of completions.filter(c => c.completed_on >= monthStart && c.completed_on <= monthEnd).sort((a, b) => a.completed_at.localeCompare(b.completed_at))) {
    const row = lg.addRow([xlDate(c.completed_on), localTime(new Date(c.completed_at)), nameOf.get(c.task_id) || c.task_code, c.done_by_name, c.logged_by_email || '', c.note || ''])
    font(row)
    row.getCell(1).numFmt = 'm/d/yyyy'
  }
  ;[11, 10, 20, 18, 28, 40].forEach((w, i) => { lg.getColumn(i + 1).width = w })

  // Print: landscape, one page wide
  wb.eachSheet(sheet => { sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } } })

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf as ArrayBuffer)
}

/** 'UC Davis Medical Center Daily Checklist December 2026.xlsx' — only letters, digits, spaces, . _ - */
export function exportFileName(groupName: string, month: string): string {
  const [y, m] = month.split('-').map(Number)
  const base = `${groupName} Daily Checklist ${MONTHS_LONG[m - 1]} ${y}`.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return `${base}.xlsx`
}
