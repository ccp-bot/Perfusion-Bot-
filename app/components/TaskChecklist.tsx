'use client'

// Tap-to-check daily checklist card, shown in chat when someone asks "What do I need to do today?".
// Data and wording come from /api/daily-tasks (app/lib/dailyTasks.ts → buildCardData).
// - Tap the box: logs the task as done by you, now. Tap your own check from today to uncheck it.
// - Tasks with equipment (Check ECMOs, Check carts, Check liver set up): tap the name to open a dropdown
//   of the items with their expiration dates (and tags for carts). Tap an item to edit it, or add/remove items.
//   Every edit saves straight to COR's master equipment list (equipment_items).

import { useCallback, useEffect, useState } from 'react'
import { isAndroidApp, shareFileAndroid } from '../lib/nativeFile'

export interface CardEquipItem {
  id: string; item: string; location: string; notes: string | null; tag: string | null; expiration: string | null; expires: string | null
  daysLeft: number | null; expiredNoDate?: boolean; noExpiry?: boolean; needsDate?: boolean
  checked?: { by: string; time: string; mine: boolean } | null // checked today
}
export interface CardEquipGroup {
  category: string; noun: string; plural: string; showTag: boolean; location: string; byLocation?: boolean
  checkable?: boolean // false for Inventory: expiration tracking only, no daily checkbox
  items: CardEquipItem[]
}
export interface CardTask {
  code: string
  name: string
  frequency: 'daily' | 'weekly' | 'quarterly'
  status: 'done' | 'due' | 'overdue'
  caption: string
  daysOverdue: number
  doneBy: string | null
  mine: boolean
  equipment?: CardEquipGroup
}
export interface CardEquip { id: string; location: string; item: string; tag: string | null; expires: string | null; daysLeft: number; noDate?: boolean; needsDate?: boolean }
export interface CardData {
  today: string
  dateLabel: string
  daily: CardTask[]
  dueToday: CardTask[]
  overdue: CardTask[]
  expiring: CardEquip[]
  done: number
  total: number
  setUp: boolean
  exportHint?: boolean
  canManage?: boolean // owner/admin: may add and remove equipment
  itemChecks?: boolean // each equipment item has its own checkbox (equipment_checks table is there)
  inventory?: CardEquipGroup // things that expire but aren't checked daily
}

const GREEN = '#22c55e'
const RED = '#e63946'
const MUTED = '#64748b'
const LINE = '1px solid rgba(255,255,255,0.06)'

function recount(d: CardData): CardData {
  const all = [...d.daily, ...d.dueToday, ...d.overdue]
  return { ...d, done: all.filter(t => t.status === 'done').length, total: all.length }
}
function nowLabel(): string {
  return new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}
/** Instant feedback while the save is in flight; the server's reply replaces it. */
function optimistic(d: CardData, code: string, checking: boolean, me: string): CardData {
  const flip = (t: CardTask): CardTask => {
    if (t.code !== code) return t
    return checking
      ? { ...t, status: 'done', doneBy: me, mine: true, caption: `${me} · ${nowLabel()}` }
      : { ...t, status: 'due', doneBy: null, mine: false, caption: t.frequency === 'daily' ? '' : t.caption }
  }
  return recount({ ...d, daily: d.daily.map(flip), dueToday: d.dueToday.map(flip), overdue: d.overdue.map(flip) })
}
/** Instant feedback for an item checkbox; when the last item is checked the task shows done. The server's reply replaces it. */
function optimisticItem(d: CardData, equipmentId: string, checking: boolean, me: string): CardData {
  const fix = (t: CardTask): CardTask => {
    if (!t.equipment || !t.equipment.items.some(i => i.id === equipmentId)) return t
    const items = t.equipment.items.map(i => i.id !== equipmentId ? i : { ...i, checked: checking ? { by: me, time: nowLabel(), mine: true } : null })
    const all = items.length > 0 && items.every(i => i.checked)
    const wasDone = t.status === 'done'
    const status: CardTask['status'] = all ? 'done' : wasDone ? 'due' : t.status
    const caption = all ? (wasDone ? t.caption : `${me} · ${nowLabel()}`) : (wasDone ? '' : t.caption)
    return { ...t, status, caption, equipment: { ...t.equipment, items } }
  }
  return recount({ ...d, daily: d.daily.map(fix), dueToday: d.dueToday.map(fix), overdue: d.overdue.map(fix) })
}

function expiryTone(daysLeft: number | null): 'red' | 'amber' | 'grey' | null {
  if (daysLeft == null) return null
  if (daysLeft < 0) return 'red'
  if (daysLeft <= 7) return 'amber'
  return daysLeft <= 30 ? 'grey' : null
}
function expiryLabel(daysLeft: number): string {
  return daysLeft < 0 ? 'Expired' : daysLeft === 0 ? 'Today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'}`
}

// ── Small pieces ───────────────────────────────────────────────
function Checkbox({ done, overdue, busy }: { done: boolean; overdue: boolean; busy: boolean }) {
  return (
    <span style={{
      width: 26, height: 26, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      border: done ? `2px solid ${GREEN}` : `2px solid ${overdue ? RED : 'rgba(255,255,255,0.28)'}`,
      background: done ? GREEN : 'transparent', transition: 'all 0.15s ease', opacity: busy ? 0.55 : 1,
    }}>
      {done && (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#052e14" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      )}
    </span>
  )
}
/**
 * Progress for a task that's a list (ECMOs, carts, liver set up). A circle, not a square, so it never reads as a
 * checkbox: the ring fills as items are checked (amber), then turns into a solid green check when all are done.
 */
function ProgressRing({ checked, total, done }: { checked: number; total: number; done: boolean }) {
  const size = 28, r = 11.5, c = 2 * Math.PI * r
  if (done) {
    return (
      <span style={{ width: size, height: size, borderRadius: '50%', background: GREEN, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#052e14" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
      </span>
    )
  }
  const frac = total ? Math.min(1, checked / total) : 0
  return (
    <span style={{ position: 'relative', width: size, height: size, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2.5" />
        {frac > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`} style={{ transition: 'stroke-dasharray 0.3s ease' }} />}
      </svg>
      <span style={{ position: 'relative', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '-0.02em', color: frac > 0 ? '#fcd34d' : '#94a3b8' }}>
        {checked}/{total}
      </span>
    </span>
  )
}

function Pill({ text, tone, small }: { text: string; tone: 'red' | 'amber' | 'grey'; small?: boolean }) {
  const c = tone === 'red' ? { bg: 'rgba(230,57,70,0.16)', fg: '#fca5a5' }
    : tone === 'amber' ? { bg: 'rgba(245,158,11,0.16)', fg: '#fcd34d' }
    : { bg: 'rgba(255,255,255,0.07)', fg: '#94a3b8' }
  return <span style={{ flexShrink: 0, fontSize: small ? '0.64rem' : '0.7rem', fontWeight: 600, padding: small ? '0.08rem 0.4rem' : '0.18rem 0.5rem', borderRadius: 999, background: c.bg, color: c.fg, whiteSpace: 'nowrap' }}>{text}</span>
}

/** One equipment item, three lines:  Name  Tag: 123456  /  Exp 1/4/27 · OR carts  [24 days]  /  note */
function ItemLines({ item, tag, showTag, expires, daysLeft, where, notes, expiredNoDate, needsDate, noExpiry, checkedBy }: {
  item: string; tag: string | null; showTag: boolean; expires: string | null; daysLeft: number | null; where?: string | null; notes?: string | null
  expiredNoDate?: boolean // red flag for no date: a cart counts as expired; inventory "Needs date"
  needsDate?: boolean     // inventory with no date yet → red "No expiration date", no pill
  noExpiry?: boolean      // switched to "doesn't expire"
  checkedBy?: string | null // "Anderson · 7:12 AM" when checked today
}) {
  if (expiredNoDate) daysLeft = -1
  const tone = noExpiry ? null : expiryTone(daysLeft)
  return (
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: '0.92rem', color: '#e2e8f0', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{item}</span>
        {showTag && (
          <span style={{ flexShrink: 0, fontSize: '0.82rem', fontWeight: tag ? 600 : 400, color: tag ? '#4ade80' : MUTED }}>
            {tag ? `Tag: ${tag}` : 'No tag'}
          </span>
        )}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
        {noExpiry
          ? <span style={{ fontSize: '0.76rem', color: MUTED }}>No expiration</span>
          : <span style={{ fontSize: '0.76rem', color: expires ? '#cbd5e1' : expiredNoDate ? '#fca5a5' : '#fcd34d' }}>{expires ? `Exp ${expires}` : 'No expiration date'}</span>}
        {where && <span style={{ fontSize: '0.74rem', color: MUTED }}>· {where}</span>}
        {tone && daysLeft != null && !needsDate && <Pill text={expiryLabel(daysLeft)} tone={tone} small />}
      </span>
      {checkedBy && <span style={{ display: 'block', fontSize: '0.72rem', color: '#86efac', marginTop: '0.15rem' }}>✓ {checkedBy}</span>}
      {notes && <span style={{ display: 'block', fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic', marginTop: '0.15rem' }}>{notes}</span>}
    </span>
  )
}
function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
      style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}
/** Small box icon for the Inventory row (sits where a checkbox would). */
function BoxIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5" /><path d="M12 12v9" />
    </svg>
  )
}

function Pencil() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}
function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: '0.66rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: MUTED, fontWeight: 700, margin: '1rem 0 0.15rem' }}>{children}</div>
}
const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: '#0d1117', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 8,
  color: '#e2e8f0', padding: '0.5rem 0.6rem', fontSize: 16 /* 16px stops iPhone zooming in */, colorScheme: 'dark', fontFamily: 'inherit',
}
const btn = (kind: 'primary' | 'plain' | 'danger'): React.CSSProperties => ({
  padding: '0.45rem 0.9rem', borderRadius: 8, fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
  border: kind === 'primary' ? 'none' : `1px solid ${kind === 'danger' ? 'rgba(230,57,70,0.45)' : 'rgba(255,255,255,0.16)'}`,
  background: kind === 'primary' ? RED : 'transparent', color: kind === 'primary' ? '#fff' : kind === 'danger' ? '#fca5a5' : '#cbd5e1',
})

// ── Card ───────────────────────────────────────────────────────
export default function TaskChecklist({ groupId, userId, userEmail, userName, initial, onChange }: {
  groupId: string | null
  userId?: string | null
  userEmail?: string | null
  userName?: string | null
  initial?: CardData | null
  onChange?: (data: CardData) => void   // Home dashboard: keeps its progress wheel and greeting in step
}) {
  const [data, setData] = useState<CardData | null>(initial || null)
  useEffect(() => { if (data && onChange) onChange(data) }, [data, onChange])
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null)
  const [loadError, setLoadError] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<string | null>(null) // equipment id, or 'new:<category>'
  const [form, setForm] = useState({ item: '', where: '', tag: '', date: '', notes: '', noExpiry: false })
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)              // month being built
  const [prepared, setPrepared] = useState<{ month: string; file: File } | null>(null) // phone: ready to share

  // Always pull the live list on open, so an old chat from history shows today's real state.
  const refresh = useCallback(async () => {
    if (!groupId) return
    try {
      const r = await fetch(`/api/daily-tasks?groupId=${encodeURIComponent(groupId)}&userId=${encodeURIComponent(userId || '')}&userEmail=${encodeURIComponent(userEmail || '')}`)
      const j = await r.json()
      if (j.card) { setData(j.card); setLoadError('') }
      else if (j.error) setLoadError(j.error)
    } catch { if (!initial) setLoadError("Couldn't load the checklist. Check your connection.") }
  }, [groupId, userId, userEmail, initial])
  useEffect(() => { refresh() }, [refresh])

  async function post(body: any): Promise<{ ok: boolean; j: any }> {
    const r = await fetch('/api/daily-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupId, userId, userEmail, ...body }) })
    const j = await r.json().catch(() => ({}))
    if (j.card) setData(j.card)
    return { ok: r.ok && !j.error, j }
  }

  // ── Check / uncheck a task ──
  async function toggle(t: CardTask) {
    if (!data || !groupId || busy) return
    if (t.status === 'done' && !t.mine) { setNote({ text: `${t.name} was checked off by ${t.doneBy}. Only they can uncheck it.`, ok: false }); return }
    const checking = t.status !== 'done'
    const before = data
    setBusy(t.code); setNote(null)
    setData(optimistic(data, t.code, checking, userName || (userEmail || '').split('@')[0] || 'You'))
    try {
      const { ok, j } = await post(checking ? { action: 'complete', taskCodes: [t.code] } : { action: 'uncheck', taskCode: t.code })
      if (!ok) { if (!j.card) setData(before); setNote({ text: j.message || j.error || "Couldn't save. Try again.", ok: false }) }
      else if (j.message && /already logged/i.test(j.message)) setNote({ text: j.message.split('\n')[0], ok: false })
    } catch { setData(before); setNote({ text: "Couldn't save. Check your connection and try again.", ok: false }) }
    setBusy(null)
  }

  // ── Check / uncheck one item ──
  async function toggleItem(it: CardEquipItem) {
    if (!data || !groupId || busy) return
    if (it.checked && !it.checked.mine) { setNote({ text: `${it.item} was checked by ${it.checked.by}. Only they can uncheck it.`, ok: false }); return }
    const checking = !it.checked
    const before = data
    setBusy(`item:${it.id}`); setNote(null)
    setData(optimisticItem(data, it.id, checking, userName || (userEmail || '').split('@')[0] || 'You'))
    try {
      const { ok, j } = await post({ action: checking ? 'checkItem' : 'uncheckItem', equipmentId: it.id })
      if (!ok) { if (!j.card) setData(before); setNote({ text: j.message || j.error || "Couldn't save. Try again.", ok: false }) }
    } catch { setData(before); setNote({ text: "Couldn't save. Check your connection and try again.", ok: false }) }
    setBusy(null)
  }

  function toggleOpen(code: string) {
    setOpen(prev => { const n = new Set(prev); n.has(code) ? n.delete(code) : n.add(code); return n })
    setEditing(null); setConfirmRemove(null)
  }

  // ── Equipment edits ──
  function startEdit(it: CardEquipItem) {
    setEditing(it.id); setConfirmRemove(null); setNote(null)
    setForm({ item: it.item, where: it.location, tag: it.tag || '', date: it.expiration || '', notes: it.notes || '', noExpiry: !!it.noExpiry })
  }
  function startAdd(g: CardEquipGroup) {
    setEditing(`new:${g.category}`); setConfirmRemove(null); setNote(null)
    setForm({ item: '', where: g.byLocation && g.items.length ? g.items[g.items.length - 1].location : '', tag: '', date: '', notes: '', noExpiry: false })
  }
  async function saveEquipment(g: CardEquipGroup, it: CardEquipItem | null) {
    if (busy) return
    const name = form.item.trim()
    if (!it && !name) { setNote({ text: `Give the ${g.noun} a name first.`, ok: false }); return }
    if (it && form.tag.trim() === (it.tag || '') && form.date === (it.expiration || '') && form.notes.trim() === (it.notes || '') && form.noExpiry === !!it.noExpiry) { setEditing(null); return }
    // '' clears a tag or note; null leaves it alone. "Doesn't expire" drops the date.
    const date = form.noExpiry ? null : form.date || null
    const change = it
      ? { id: it.id, category: g.category, tag: g.showTag ? form.tag.trim() : null, expiration_date: date, notes: form.notes.trim(), does_not_expire: form.noExpiry }
      : { category: g.category, location: form.where.trim() || g.location, item: name, tag: form.tag.trim() || null, expiration_date: date, notes: form.notes.trim() || null, does_not_expire: form.noExpiry }
    setBusy(it ? it.id : 'new'); setNote(null)
    try {
      const { ok, j } = await post({ action: 'equipment', changes: [change] })
      if (ok) { setEditing(null); setNote({ text: it ? `Saved ${it.item}.` : `Added ${name}.`, ok: true }) }
      else setNote({ text: (j.message || j.error || "Couldn't save. Try again.").split('\n')[0], ok: false })
    } catch { setNote({ text: "Couldn't save. Check your connection and try again.", ok: false }) }
    setBusy(null)
  }
  async function remove(it: CardEquipItem) {
    if (busy) return
    if (confirmRemove !== it.id) { setConfirmRemove(it.id); return }
    setBusy(it.id); setNote(null)
    try {
      const { ok, j } = await post({ action: 'removeEquipment', id: it.id })
      if (ok) { setEditing(null); setConfirmRemove(null); setNote({ text: `Removed ${it.item}.`, ok: true }) }
      else setNote({ text: j.message || j.error || "Couldn't remove. Try again.", ok: false })
    } catch { setNote({ text: "Couldn't remove. Check your connection and try again.", ok: false }) }
    setBusy(null)
  }

  // ── Excel export ──
  // Desktop: one tap downloads. Phone: first tap builds the file, second tap opens the share sheet
  // (Save to Files, Mail, AirDrop…) — iPhone only allows the share sheet straight from a tap.
  const isPhone = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  function monthKey(offset: number): string {
    const [y, m] = (data?.today || new Date().toISOString().slice(0, 10)).split('-').map(Number)
    const d = new Date(Date.UTC(y, m - 1 + offset, 1))
    return d.toISOString().slice(0, 7)
  }
  function monthLabel(key: string): string {
    const [y, m] = key.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  }
  async function exportMonth(month: string) {
    if (!groupId || exporting) return
    setExporting(month); setNote(null); setPrepared(null)
    try {
      const r = await fetch(`/api/daily-tasks/export?groupId=${encodeURIComponent(groupId)}&month=${month}`)
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "Couldn't build the spreadsheet.") }
      const blob = await r.blob()
      const cd = r.headers.get('Content-Disposition') || ''
      const utf = cd.match(/filename\*=UTF-8''([^;]+)/i), plain = cd.match(/filename="([^"]+)"/i)
      const name = (utf ? decodeURIComponent(utf[1]) : plain ? plain[1] : '') || `Daily Checklist ${monthLabel(month)}.xlsx`
      const file = new File([blob], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const nav: any = navigator
      if (isAndroidApp()) {
        // Android app: no downloads in the app, so open the share sheet (Drive, Files, Gmail…)
        if (await shareFileAndroid(file, name)) setNote({ text: `Saved ${name}`, ok: true })
      } else if (isPhone && nav.canShare && nav.canShare({ files: [file] })) {
        setPrepared({ month, file })
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(file); a.download = name
        document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 5000)
        setNote({ text: `Downloaded ${name}`, ok: true })
      }
    } catch (e: any) {
      setNote({ text: e?.message || "Couldn't export. Try again.", ok: false })
    }
    setExporting(null)
  }
  async function sharePrepared() {
    if (!prepared) return
    try {
      await (navigator as any).share({ files: [prepared.file], title: prepared.file.name })
      setNote({ text: `Saved ${prepared.file.name}`, ok: true })
      setPrepared(null)
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        // Share sheet refused: open the file instead (iPhone shows it with its own share button)
        window.location.href = URL.createObjectURL(prepared.file)
      }
    }
  }

  if (!data) {
    return <div style={{ fontSize: '0.85rem', color: loadError ? '#fca5a5' : MUTED, padding: '0.25rem 0' }}>{loadError || 'Loading checklist…'}</div>
  }

  const pct = data.total ? Math.round((data.done / data.total) * 100) : 100
  const allDone = data.total > 0 && data.done === data.total
  const anyEquipment = [...data.daily, ...data.dueToday, ...data.overdue].some(t => t.equipment)

  const exportRow = (
    <div style={data.exportHint
      ? { marginTop: '0.8rem', padding: '0.65rem 0.75rem', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 }
      : { marginTop: '0.9rem', paddingTop: '0.6rem', borderTop: LINE }}>
      <div style={{ fontSize: '0.74rem', color: MUTED, marginBottom: '0.45rem' }}>
        {data.exportHint ? 'Your checklist as an Excel workbook — Daily log, Expiration dates, Equipment, Pump cleaning, Completion log.' : 'Export to Excel'}
      </div>
      {prepared ? (
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={sharePrepared} style={btn('primary')}>Save {monthLabel(prepared.month)} spreadsheet</button>
          <button onClick={() => setPrepared(null)} style={{ ...btn('plain'), border: 'none' }}>Cancel</button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {[0, -1].map(off => {
            const key = monthKey(off)
            return (
              <button key={key} onClick={() => exportMonth(key)} disabled={!!exporting} style={{ ...btn(off === 0 && data.exportHint ? 'primary' : 'plain'), opacity: exporting && exporting !== key ? 0.5 : 1 }}>
                {exporting === key ? 'Building…' : off === 0 ? `This month` : `Last month`}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )

  // ── Edit form (existing item or new one) ──
  const editForm = (g: CardEquipGroup, it: CardEquipItem | null) => {
    const saving = busy === (it ? it.id : 'new')
    return (
      <div key={it ? it.id : 'new'} style={{ padding: '0.65rem 0', borderBottom: LINE }}>
        {it
          ? <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#f8fafc', marginBottom: '0.5rem' }}>{it.item}{it.location && it.location !== g.location ? <span style={{ fontWeight: 400, color: MUTED }}> · {it.location}</span> : null}</div>
          : <label style={{ display: 'block', marginBottom: '0.5rem' }}>
              <span style={{ display: 'block', fontSize: '0.72rem', color: MUTED, marginBottom: '0.2rem' }}>New {g.noun}</span>
              <input autoFocus value={form.item} onChange={e => setForm({ ...form, item: e.target.value })} style={inputStyle}
                placeholder={g.category.toLowerCase() === 'ecmo' ? 'e.g. ECMO 3/8" Vital Flow' : g.category.toLowerCase() === 'cart' ? 'e.g. Cart #4' : g.category.toLowerCase() === 'inventory' ? 'e.g. Cardioplegia sets' : 'Name'} />
              <span style={{ display: 'block', fontSize: '0.72rem', color: MUTED, margin: '0.5rem 0 0.2rem' }}>Where (optional)</span>
              <input value={form.where} onChange={e => setForm({ ...form, where: e.target.value })} style={inputStyle}
                placeholder={g.category.toLowerCase() === 'inventory' ? 'e.g. Perfusion storage, OR 43' : 'e.g. CTICU, PICU, OR carts'} />
            </label>}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {g.showTag && (
            <label style={{ flex: '1 1 140px', minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.72rem', color: MUTED, marginBottom: '0.2rem' }}>Tag</span>
              <input value={form.tag} onChange={e => setForm({ ...form, tag: e.target.value })} style={inputStyle} inputMode="numeric" placeholder="Tag #" />
            </label>
          )}
          {!form.noExpiry && (
            <label style={{ flex: '1 1 140px', minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.72rem', color: MUTED, marginBottom: '0.2rem' }}>Expiration</span>
              <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} style={inputStyle} />
            </label>
          )}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.55rem', cursor: 'pointer', fontSize: '0.85rem', color: '#cbd5e1' }}>
          <input type="checkbox" checked={form.noExpiry} onChange={e => setForm({ ...form, noExpiry: e.target.checked })} style={{ width: 18, height: 18, accentColor: GREEN, margin: 0 }} />
          Doesn&apos;t expire
        </label>
        <label style={{ display: 'block', marginTop: '0.5rem' }}>
          <span style={{ display: 'block', fontSize: '0.72rem', color: MUTED, marginBottom: '0.2rem' }}>Note (optional)</span>
          <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={inputStyle}
            placeholder={g.checkable === false ? 'e.g. 4 boxes, lot 12345' : 'e.g. Expiration is for cannulas'} />
        </label>
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
          <button onClick={() => saveEquipment(g, it)} disabled={saving} style={{ ...btn('primary'), opacity: saving ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Save'}</button>
          <button onClick={() => { setEditing(null); setConfirmRemove(null) }} disabled={saving} style={btn('plain')}>Cancel</button>
          {it && data.canManage && (
            <button onClick={() => remove(it)} disabled={saving} style={{ ...btn('danger'), border: 'none', padding: '0.45rem 0.2rem', marginLeft: 'auto' }}>
              {confirmRemove === it.id ? 'Tap again to remove' : 'Remove'}
            </button>
          )}
        </div>
      </div>
    )
  }

  // ── Dropdown of a task's equipment ──
  const equipmentPanel = (g: CardEquipGroup) => (
    <div style={{ margin: '0 0 0.7rem 0.5rem', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 12, padding: '0.15rem 0.75rem 0.5rem' }}>
      {g.items.length === 0 && editing !== `new:${g.category}` && (
        <div style={{ fontSize: '0.82rem', color: MUTED, padding: '0.6rem 0' }}>{g.checkable === false ? 'Nothing on the inventory list yet.' : `No ${g.plural} on the list yet.`}</div>
      )}
      {g.items.map((it, idx) => {
        const heading = g.byLocation && (idx === 0 || g.items[idx - 1].location !== it.location)
          ? <div key={`h-${it.location}`} style={{ fontSize: '0.66rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, padding: idx === 0 ? '0.55rem 0 0.1rem' : '0.85rem 0 0.1rem' }}>{it.location}</div>
          : null
        if (editing === it.id) return <div key={it.id}>{heading}{editForm(g, it)}</div>
        const showWhere = !g.byLocation && it.location && it.location !== g.location && !it.item.toLowerCase().includes(it.location.toLowerCase())
        return (
          <div key={it.id}>{heading}
          {data.itemChecks && g.checkable !== false ? (
            // Checkable item: the whole row is the checkbox; the pencil edits
            <div style={{ display: 'flex', alignItems: 'stretch', borderBottom: LINE }}>
              <button onClick={() => toggleItem(it)} disabled={busy === `item:${it.id}`} aria-pressed={!!it.checked} aria-label={`${it.checked ? 'Uncheck' : 'Check'} ${it.item}`} style={{
                flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '0.65rem', minHeight: 50, padding: '0.5rem 0',
                background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit',
              }}>
                <Checkbox done={!!it.checked} overdue={false} busy={busy === `item:${it.id}`} />
                <ItemLines item={it.item} tag={it.tag} showTag={g.showTag} expires={it.expires} daysLeft={it.daysLeft} where={showWhere ? it.location : null} notes={it.notes}
                  expiredNoDate={it.expiredNoDate} needsDate={it.needsDate} noExpiry={it.noExpiry} checkedBy={it.checked ? `${it.checked.by} · ${it.checked.time}` : null} />
              </button>
              <button onClick={() => startEdit(it)} aria-label={`Edit ${it.item}`} style={{
                width: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
                background: 'transparent', border: 'none', cursor: 'pointer', padding: 0,
              }}>
                <Pencil />
              </button>
            </div>
          ) : (
            // Inventory (or item checks not set up yet): tap the row to edit
            <button onClick={() => startEdit(it)} style={{
              display: 'flex', alignItems: 'center', gap: '0.6rem', width: '100%', minHeight: 46, padding: '0.5rem 0',
              background: 'transparent', border: 'none', borderBottom: LINE, textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit',
            }}>
              <ItemLines item={it.item} tag={it.tag} showTag={g.showTag} expires={it.expires} daysLeft={it.daysLeft} where={showWhere ? it.location : null} notes={it.notes}
                expiredNoDate={it.expiredNoDate} needsDate={it.needsDate} noExpiry={it.noExpiry} checkedBy={it.checked ? `${it.checked.by} · ${it.checked.time}` : null} />
              <Pencil />
            </button>
          )}
          </div>
        )
      })}
      {!data.canManage ? null : editing === `new:${g.category}`
        ? editForm(g, null)
        : <button onClick={() => startAdd(g)} style={{ background: 'transparent', border: 'none', color: '#93c5fd', fontSize: '0.85rem', fontWeight: 600, padding: '0.55rem 0 0.15rem', cursor: 'pointer', fontFamily: 'inherit' }}>
            + Add {g.noun}
          </button>}
    </div>
  )

  // ── One task row ──
  const row = (t: CardTask) => {
    const done = t.status === 'done'
    const overdue = t.status === 'overdue'
    const name = (
      <span style={{ display: 'block', fontSize: '0.98rem', lineHeight: 1.3, color: done ? MUTED : '#e2e8f0', textDecorationLine: done ? 'line-through' : 'none', textDecorationColor: 'rgba(100,116,139,0.6)' }}>
        {t.name}
      </span>
    )

    // Plain task: the whole row is the checkbox
    if (!t.equipment) {
      return (
        <button key={t.code} onClick={() => toggle(t)} disabled={busy === t.code} aria-pressed={done} style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', minHeight: 48, padding: '0.45rem 0.1rem',
          background: 'transparent', border: 'none', borderBottom: LINE, textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit',
        }}>
          <Checkbox done={done} overdue={overdue} busy={busy === t.code} />
          <span style={{ flex: 1, minWidth: 0 }}>
            {name}
            {t.caption && <span style={{ display: 'block', fontSize: '0.74rem', color: MUTED, marginTop: '0.12rem' }}>{t.caption}</span>}
          </span>
          {overdue && <Pill text={`${t.daysOverdue} day${t.daysOverdue === 1 ? '' : 's'} late`} tone="red" />}
        </button>
      )
    }

    // Task with equipment. With item checks: each item has its own box, the task box shows progress (tap = open list).
    // Without (table not set up, or an empty list): the task box checks the whole task off.
    const g = t.equipment
    const isOpen = open.has(t.code)
    const perItem = !!data.itemChecks && g.items.length > 0
    const checkedCount = g.items.filter(i => i.checked).length
    if (perItem) {
      const left = g.items.length - checkedCount
      const guide = done ? t.caption
        : checkedCount === 0 ? `Tap to check each ${g.noun}`
        : `${left} ${left === 1 ? g.noun : g.plural} left`
      return (
        <div key={t.code} style={{ borderBottom: LINE }}>
          <button onClick={() => toggleOpen(t.code)} aria-expanded={isOpen} aria-label={`${t.name}: ${checkedCount} of ${g.items.length} checked`} style={{
            display: 'flex', alignItems: 'center', gap: '0.65rem', width: '100%', minHeight: 52, padding: '0.45rem 0.1rem',
            background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit',
          }}>
            <ProgressRing checked={checkedCount} total={g.items.length} done={done} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {name}
              {guide && <span style={{ display: 'block', fontSize: '0.74rem', color: !done && checkedCount === 0 ? '#93c5fd' : MUTED, marginTop: '0.12rem' }}>{guide}</span>}
            </span>
            {overdue && <Pill text={`${t.daysOverdue} day${t.daysOverdue === 1 ? '' : 's'} late`} tone="red" />}
            <Chevron open={isOpen} />
          </button>
          {isOpen && equipmentPanel(g)}
        </div>
      )
    }
    return (
      <div key={t.code} style={{ borderBottom: LINE }}>
        <div style={{ display: 'flex', alignItems: 'center', minHeight: 48 }}>
          {(
          <button onClick={() => toggle(t)} disabled={busy === t.code} aria-pressed={done} aria-label={`Mark ${t.name} ${done ? 'not done' : 'done'}`}
            style={{ background: 'transparent', border: 'none', padding: '0.45rem 0.75rem 0.45rem 0.1rem', cursor: 'pointer', display: 'flex' }}>
            <Checkbox done={done} overdue={overdue} busy={busy === t.code} />
          </button>
          )}
          <button onClick={() => toggleOpen(t.code)} aria-expanded={isOpen} style={{
            flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.45rem 0.1rem 0.45rem 0',
            background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit',
          }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              {name}
              {t.caption && <span style={{ display: 'block', fontSize: '0.74rem', color: MUTED, marginTop: '0.12rem' }}>{t.caption}</span>}
            </span>
            {overdue && <Pill text={`${t.daysOverdue} day${t.daysOverdue === 1 ? '' : 's'} late`} tone="red" />}
            <Chevron open={isOpen} />
          </button>
        </div>
        {isOpen && equipmentPanel(g)}
      </div>
    )
  }

  return (
    <div style={{ minWidth: 'min(340px, 70vw)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '0.75rem' }}>
        <div>
          <div style={{ fontSize: '0.66rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: RED, fontWeight: 700 }}>Today&apos;s checklist</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#f8fafc', marginTop: '0.1rem' }}>{data.dateLabel}</div>
        </div>
        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: allDone ? GREEN : '#94a3b8', whiteSpace: 'nowrap' }}>
          {allDone ? 'All done' : `${data.done} of ${data.total} done`}
        </div>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.08)', overflow: 'hidden', margin: '0.6rem 0 0.2rem' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: allDone ? GREEN : RED, borderRadius: 3, transition: 'width 0.3s ease, background 0.3s ease' }} />
      </div>

      {data.exportHint && exportRow}

      {!data.setUp && <div style={{ fontSize: '0.85rem', color: MUTED, marginTop: '0.8rem' }}>No daily tasks are set up for this department yet.</div>}

      {data.daily.length > 0 && (<><SectionLabel>Daily</SectionLabel>{data.daily.map(row)}</>)}
      {data.dueToday.length > 0 && (<><SectionLabel>Due today</SectionLabel>{data.dueToday.map(row)}</>)}
      {data.overdue.length > 0 && (<><SectionLabel>Still overdue</SectionLabel>{data.overdue.map(row)}</>)}

      {/* All equipment expiring soon, from the master list */}
      <SectionLabel>Expiring in 30 days</SectionLabel>
      {data.expiring.length === 0 ? (
        <div style={{ fontSize: '0.8rem', color: MUTED, padding: '0.35rem 0.1rem' }}>Nothing expiring</div>
      ) : data.expiring.map(eq => {
        const tone = expiryTone(eq.daysLeft) || 'grey'
        const dot = tone === 'red' ? RED : tone === 'amber' ? '#f59e0b' : '#475569'
        return (
          <div key={eq.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minHeight: 48, padding: '0.45rem 0.1rem', borderBottom: LINE }}>
            <span style={{ width: 26, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: dot }} />
            </span>
            <ItemLines item={eq.item} tag={eq.tag} showTag={!!eq.tag} expires={eq.expires} daysLeft={eq.daysLeft} expiredNoDate={eq.noDate} needsDate={eq.needsDate}
              where={eq.item.toLowerCase().includes(eq.location.toLowerCase()) ? null : eq.location} />
          </div>
        )
      })}

      {/* Inventory: things that expire but aren't part of a daily check */}
      {data.inventory && (data.inventory.items.length > 0 || data.canManage) && (() => {
        const inv = data.inventory!
        const isOpen = open.has('inventory')
        return (
          <>
            <SectionLabel>Inventory</SectionLabel>
            <div style={{ borderBottom: LINE }}>
              <button onClick={() => toggleOpen('inventory')} aria-expanded={isOpen} style={{
                display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', minHeight: 48, padding: '0.45rem 0.1rem',
                background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit',
              }}>
                <span style={{ width: 26, display: 'flex', justifyContent: 'center', flexShrink: 0 }}><BoxIcon /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  All inventory
                  <span style={{ display: 'block', fontSize: '0.74rem', color: MUTED, marginTop: '0.12rem' }}>Expiration dates only · not checked daily</span>
                </span>
                <Chevron open={isOpen} />
              </button>
              {isOpen && equipmentPanel(inv)}
            </div>
          </>
        )
      })()}

      {note && <div style={{ fontSize: '0.78rem', color: note.ok ? '#86efac' : '#fcd34d', marginTop: '0.6rem' }}>{note.text}</div>}
      {!data.exportHint && exportRow}
      <div style={{ fontSize: '0.74rem', color: MUTED, marginTop: '0.75rem', lineHeight: 1.45 }}>
        {anyEquipment && data.itemChecks
          ? <>Square box: tap when the task is done. Circle: tap to open the list and check each item — it turns green when they’re all checked. Pencil: edit a date, tag or note.</>
          : <>Tap the box when a task is done.{anyEquipment ? ' Tap a task’s name to see and edit its equipment.' : ''}</>}
      </div>
    </div>
  )
}
