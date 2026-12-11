'use client'

// Tap-to-check daily checklist card, shown in chat when someone asks "What do I need to do today?".
// Data and wording come from /api/daily-tasks (app/lib/dailyTasks.ts → buildCardData).
// Tapping a task logs it as done by you, right now. Tapping your own check from today unchecks it.

import { useCallback, useEffect, useState } from 'react'

export interface CardTask {
  code: string
  name: string
  frequency: 'daily' | 'weekly' | 'quarterly'
  status: 'done' | 'due' | 'overdue'
  caption: string
  daysOverdue: number
  doneBy: string | null
  mine: boolean
}
export interface CardEquip { id: string; location: string; item: string; tag: string | null; expires: string | null; daysLeft: number }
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
}

const GREEN = '#22c55e'
const RED = '#e63946'
const MUTED = '#64748b'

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

function Pill({ text, tone }: { text: string; tone: 'red' | 'amber' | 'grey' }) {
  const c = tone === 'red' ? { bg: 'rgba(230,57,70,0.16)', fg: '#fca5a5' }
    : tone === 'amber' ? { bg: 'rgba(245,158,11,0.16)', fg: '#fcd34d' }
    : { bg: 'rgba(255,255,255,0.07)', fg: '#94a3b8' }
  return (
    <span style={{ flexShrink: 0, fontSize: '0.7rem', fontWeight: 600, padding: '0.18rem 0.5rem', borderRadius: 999, background: c.bg, color: c.fg, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: '0.66rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: MUTED, fontWeight: 700, margin: '1rem 0 0.15rem' }}>
      {children}
    </div>
  )
}

export default function TaskChecklist({ groupId, userId, userEmail, userName, initial }: {
  groupId: string | null
  userId?: string | null
  userEmail?: string | null
  userName?: string | null
  initial?: CardData | null
}) {
  const [data, setData] = useState<CardData | null>(initial || null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [loadError, setLoadError] = useState('')

  // Always pull the live list on open, so an old chat from history shows today's real state.
  const refresh = useCallback(async () => {
    if (!groupId) return
    try {
      const r = await fetch(`/api/daily-tasks?groupId=${encodeURIComponent(groupId)}&userEmail=${encodeURIComponent(userEmail || '')}`)
      const j = await r.json()
      if (j.card) { setData(j.card); setLoadError('') }
      else if (j.error) setLoadError(j.error)
    } catch { if (!initial) setLoadError("Couldn't load the checklist. Check your connection.") }
  }, [groupId, userEmail, initial])

  useEffect(() => { refresh() }, [refresh])

  async function toggle(t: CardTask) {
    if (!data || !groupId || busy) return
    if (t.status === 'done' && !t.mine) {
      setNote(`${t.name} was checked off by ${t.doneBy}. Only they can uncheck it.`)
      return
    }
    const checking = t.status !== 'done'
    const before = data
    setBusy(t.code)
    setNote('')
    setData(optimistic(data, t.code, checking, userName || (userEmail || '').split('@')[0] || 'You'))
    try {
      const r = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checking
          ? { action: 'complete', groupId, taskCodes: [t.code], userId, userEmail }
          : { action: 'uncheck', groupId, taskCode: t.code, userEmail }),
      })
      const j = await r.json()
      if (j.card) setData(j.card)
      if (!r.ok || j.error) { if (!j.card) setData(before); setNote(j.message || j.error || "Couldn't save. Try again.") }
      else if (j.message && /already logged/i.test(j.message)) setNote(j.message.split('\n')[0])
    } catch {
      setData(before)
      setNote("Couldn't save. Check your connection and try again.")
    }
    setBusy(null)
  }

  if (!data) {
    return <div style={{ fontSize: '0.85rem', color: loadError ? '#fca5a5' : MUTED, padding: '0.25rem 0' }}>{loadError || 'Loading checklist…'}</div>
  }

  const pct = data.total ? Math.round((data.done / data.total) * 100) : 100
  const allDone = data.total > 0 && data.done === data.total

  const row = (t: CardTask) => {
    const done = t.status === 'done'
    const overdue = t.status === 'overdue'
    return (
      <button
        key={t.code}
        onClick={() => toggle(t)}
        disabled={busy === t.code}
        aria-pressed={done}
        style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', minHeight: 48,
          padding: '0.45rem 0.1rem', background: 'transparent', border: 'none',
          borderBottom: '1px solid rgba(255,255,255,0.06)', textAlign: 'left', cursor: 'pointer',
          color: 'inherit', font: 'inherit', WebkitTapHighlightColor: 'transparent',
        }}
      >
        <Checkbox done={done} overdue={overdue} busy={busy === t.code} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: '0.98rem', lineHeight: 1.3, color: done ? MUTED : '#e2e8f0', textDecorationLine: done ? 'line-through' : 'none', textDecorationColor: 'rgba(100,116,139,0.6)' }}>
            {t.name}
          </span>
          {t.caption && <span style={{ display: 'block', fontSize: '0.74rem', color: MUTED, marginTop: '0.12rem' }}>{t.caption}</span>}
        </span>
        {overdue && <Pill text={`${t.daysOverdue} day${t.daysOverdue === 1 ? '' : 's'} late`} tone="red" />}
      </button>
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

      {!data.setUp && (
        <div style={{ fontSize: '0.85rem', color: MUTED, marginTop: '0.8rem' }}>No daily tasks are set up for this department yet.</div>
      )}

      {data.daily.length > 0 && (<><SectionLabel>Daily</SectionLabel>{data.daily.map(row)}</>)}
      {data.dueToday.length > 0 && (<><SectionLabel>Due today</SectionLabel>{data.dueToday.map(row)}</>)}
      {data.overdue.length > 0 && (<><SectionLabel>Still overdue</SectionLabel>{data.overdue.map(row)}</>)}

      {/* Equipment */}
      <SectionLabel>Expiring in 30 days</SectionLabel>
      {data.expiring.length === 0 ? (
        <div style={{ fontSize: '0.8rem', color: MUTED, padding: '0.35rem 0.1rem' }}>Nothing expiring</div>
      ) : data.expiring.map(eq => {
        const tone = eq.daysLeft < 0 ? 'red' : eq.daysLeft <= 7 ? 'amber' : 'grey'
        const label = eq.daysLeft < 0 ? 'Expired' : eq.daysLeft === 0 ? 'Today' : `${eq.daysLeft} day${eq.daysLeft === 1 ? '' : 's'}`
        const dot = tone === 'red' ? RED : tone === 'amber' ? '#f59e0b' : '#475569'
        return (
          <div key={eq.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minHeight: 48, padding: '0.45rem 0.1rem', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <span style={{ width: 26, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: dot }} />
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.95rem', color: '#e2e8f0', lineHeight: 1.3 }}>{eq.item}</span>
              <span style={{ display: 'block', fontSize: '0.74rem', color: MUTED, marginTop: '0.12rem' }}>
                {[eq.location, eq.tag ? `Tag ${eq.tag}` : null, eq.expires ? `Exp ${eq.expires}` : null].filter(Boolean).join(' · ')}
              </span>
            </span>
            <Pill text={label} tone={tone} />
          </div>
        )
      })}

      {note && <div style={{ fontSize: '0.78rem', color: '#fcd34d', marginTop: '0.6rem' }}>{note}</div>}
      <div style={{ fontSize: '0.74rem', color: MUTED, marginTop: '0.75rem', lineHeight: 1.45 }}>
        Tap a task when it&apos;s done. Swapped equipment? Tell me, like &quot;ECMO 2 oxygenator swapped, tag 5520, exp 6/30/27&quot;.
      </div>
    </div>
  )
}
