'use client'

// Home screen for hospital members (Dec 2026 redesign, board "R2Home"):
// COR-H greeting with how many things are left today, a compact checklist with a progress ring,
// equipment expiring in 30 days, recent cases, pinned answers and quick-launch tiles.
// The compact checklist taps through to the full tap-to-check card (TaskChecklist) for equipment lists.
// Free users don't see this — their Home is the "Hello, I am COR" screen.

import { useCallback, useEffect, useState } from 'react'
import TaskChecklist from './TaskChecklist'
import NeonIcon, { NeonName } from './NeonIcon'
import type { CardData, CardTask, CardEquip } from '../lib/dailyTasks'

type PinnedConv = { id: number | string; title: string }
type CaseRow = { id: string; procedure?: string | null; case_date?: string | null; case_number?: string | null; status?: string | null; created_at?: string }
export type HomeAction = 'ask' | 'logcase' | 'equipment' | 'schedule' | 'cases'

const CYAN = '#5eeaff'
const RED = '#ff4d5a'
const CARD: React.CSSProperties = {
  background: 'linear-gradient(160deg, rgba(94,234,255,0.05), rgba(13,17,23,0.92) 45%)',
  border: '1px solid rgba(94,234,255,0.2)', borderRadius: '16px', boxShadow: '0 0 22px rgba(94,234,255,0.06)',
  padding: '1rem 1.1rem', minWidth: 0,
}
const LABEL: React.CSSProperties = { fontSize: '0.7rem', letterSpacing: '0.16em', fontWeight: 800, color: CYAN, textTransform: 'uppercase', marginBottom: '0.6rem' }
const ROW: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.5rem 0', borderBottom: '1px solid rgba(94,234,255,0.08)', minWidth: 0 }

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function itemsLeft(t: CardTask): number | null {
  const g = t.equipment
  if (!g || !g.checkable) return null
  return g.items.filter(i => !i.checked).length
}

function Ring({ done, total, size = 96 }: { done: number; total: number; size?: number }) {
  const stroke = size > 60 ? 8 : 4
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = total ? Math.min(done / total, 1) : 0
  const color = total && done >= total ? '#22c55e' : CYAN
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(94,234,255,0.12)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: 'stroke-dashoffset 0.4s ease' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size > 60 ? '1.45rem' : '0.72rem', fontWeight: 800, color: '#f1f5f9' }}>{done}/{total}</div>
    </div>
  )
}

function expiryStyle(e: CardEquip): { color: string; label: string; pct: number } {
  if (e.noDate || e.needsDate) return { color: RED, label: 'No date', pct: 1 }
  if (e.daysLeft < 0) return { color: RED, label: 'Expired', pct: 1 }
  const label = e.daysLeft === 0 ? 'Today' : `${e.daysLeft} day${e.daysLeft === 1 ? '' : 's'}`
  const color = e.daysLeft <= 7 ? '#f59e0b' : e.daysLeft <= 14 ? '#fbbf24' : CYAN
  return { color, label, pct: Math.max(0.12, 1 - e.daysLeft / 30) }
}

export default function HomeDashboard({ groupId, groupName, userId, userEmail, userName, pinned, onOpenConversation, onQuick }: {
  groupId: string
  groupName?: string | null
  userId?: string
  userEmail?: string
  userName?: string | null
  pinned: PinnedConv[]
  onOpenConversation: (conv: PinnedConv) => void
  onQuick: (action: HomeAction) => void
}) {
  const [card, setCard] = useState<CardData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [cases, setCases] = useState<CaseRow[]>([])
  const [full, setFull] = useState(false)       // full tap-to-check card open
  const [busy, setBusy] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  const load = useCallback(() =>
    fetch(`/api/daily-tasks?groupId=${encodeURIComponent(groupId)}`)
      .then(r => r.json())
      .then(j => { if (j.card) { setCard(j.card); setLoadError(false) } else setLoadError(true) })
      .catch(() => setLoadError(true)), [groupId])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    let off = false
    fetch(`/api/cases?userId=${encodeURIComponent(userId || '')}`).then(r => r.json()).then(j => { if (!off) setCases((j.cases || []).slice(0, 3)) }).catch(() => {})
    return () => { off = true }
  }, [userId])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t) }, [])

  async function check(t: CardTask) {
    if (t.equipment || t.status === 'done') { setFull(true); return }
    if (busy) return
    setBusy(t.code)
    try {
      const r = await fetch('/api/daily-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'complete', groupId, taskCodes: [t.code] }) })
      const j = await r.json().catch(() => ({}))
      if (j.card) setCard(j.card)
    } catch { /* leave as is */ }
    setBusy(null)
  }

  const all: CardTask[] = card ? [...card.overdue, ...card.daily, ...card.dueToday] : []
  const open = all.filter(t => t.status !== 'done').sort((a, b) => b.daysOverdue - a.daysOverdue)
  const done = all.filter(t => t.status === 'done')
  const shown = [...open, ...done].slice(0, 5)
  const left = card ? Math.max(card.total - card.done, 0) : 0
  const first = open[0]
  const lead = (t: CardTask) => /^check\s+/i.test(t.name) ? t.name.replace(/^check\s+/i, 'the ') : t.name.toLowerCase()
  const corSays = !card ? 'Pulling up today’s list…'
    : !card.setUp ? 'No checklist is set up for this hospital yet.'
    : !first ? 'Everything’s done for today. Nice work.'
    : first.daysOverdue > 0 ? `Start with ${lead(first)}. ${/^the .*s$/i.test(lead(first)) ? 'They’re' : 'It’s'} ${first.daysOverdue} day${first.daysOverdue === 1 ? '' : 's'} late.`
    : `Start with ${lead(first)}.`
  const dateLine = `${now.toLocaleDateString('en-US', { weekday: 'long' })} · ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}${groupName ? ` · ${groupName}` : ''}`

  const quick: { icon: NeonName; title: string; sub: string; action: HomeAction }[] = [
    { icon: 'Ask', title: 'Ask a protocol', sub: 'With the exact source', action: 'ask' },
    { icon: 'Log', title: 'Log a case', sub: 'Talk, COR fills it in', action: 'logcase' },
    { icon: 'Equipment', title: 'Equipment', sub: 'Dates, tags, inventory', action: 'equipment' },
    { icon: 'Schedule', title: 'Schedule', sub: 'Who’s on call', action: 'schedule' },
  ]

  return (
    <div className="home-dash" style={{ maxWidth: '980px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem', paddingBottom: '0.5rem' }}>
      {/* Greeting */}
      <div className="home-head" style={{ display: 'flex', alignItems: 'center', gap: '1.1rem' }}>
        <img className="home-corh" src="/cor-h.webp" alt="COR-H" style={{ height: '120px', width: 'auto', flexShrink: 0, filter: 'drop-shadow(0 0 14px rgba(94,234,255,0.35))', animation: 'bob 2.6s ease-in-out infinite' }} />
        <div style={{ minWidth: 0 }}>
          <div className="home-date" style={{ fontSize: '0.72rem', letterSpacing: '0.16em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>{dateLine}</div>
          <div className="home-title" style={{ fontSize: '2rem', fontWeight: 800, color: '#f8fafc', margin: '0.25rem 0 0.55rem', letterSpacing: '-0.01em', lineHeight: 1.15 }}>
            {greeting()}.{' '}
            {card?.setUp && (left > 0
              ? <><span style={{ color: RED, textShadow: '0 0 14px rgba(255,77,90,0.45)' }}>{left} thing{left === 1 ? '' : 's'}</span> left today.</>
              : <span style={{ color: '#22c55e' }}>All done today.</span>)}
          </div>
          <div className="home-says" style={{ display: 'inline-block', padding: '0.5rem 0.9rem', borderRadius: '10px', border: '1px solid rgba(94,234,255,0.3)', background: 'rgba(94,234,255,0.05)', color: '#cbd5e1', fontSize: '0.88rem' }}>
            &ldquo;{corSays}&rdquo;
          </div>
        </div>
      </div>

      {/* Checklist + expiring */}
      <div className="home-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '1rem' }}>
        <div style={CARD}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={LABEL}>Today&rsquo;s checklist</div>
            {card?.setUp && <div className="home-ring-small" style={{ display: 'none', marginLeft: 'auto', marginRight: '0.6rem', marginBottom: '0.6rem' }}><Ring done={card.done} total={card.total} size={44} /></div>}
            {card?.setUp && <button onClick={() => setFull(f => !f)} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '0.72rem', cursor: 'pointer', marginBottom: '0.6rem' }}>{full ? 'Hide full list' : 'Open full list'}</button>}
          </div>
          {!card ? (
            <div style={{ color: '#64748b', fontSize: '0.85rem', padding: '1rem 0' }}>{loadError ? 'Couldn’t load today’s checklist.' : 'Loading…'}</div>
          ) : !card.setUp ? (
            <div style={{ color: '#64748b', fontSize: '0.85rem', padding: '1rem 0' }}>No daily checklist for this hospital yet.</div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem' }}>
              <div className="home-ring-big"><Ring done={card.done} total={card.total} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {shown.map(t => {
                  const isDone = t.status === 'done'
                  const n = itemsLeft(t)
                  const right = isDone ? (t.caption.split(' · ').pop() || '')
                    : t.daysOverdue > 0 ? `${t.daysOverdue} day${t.daysOverdue === 1 ? '' : 's'} late`
                    : n !== null ? `${n} left` : ''
                  return (
                    <button key={t.code} onClick={() => check(t)} disabled={busy === t.code} style={{ ...ROW, width: '100%', background: 'none', border: 'none', borderBottom: ROW.borderBottom, cursor: 'pointer', textAlign: 'left', opacity: busy === t.code ? 0.5 : 1 }}>
                      <span style={{ width: 20, height: 20, borderRadius: 5, flexShrink: 0, border: isDone ? 'none' : `2px solid ${t.daysOverdue > 0 ? RED : 'rgba(148,163,184,0.6)'}`, background: isDone ? '#22c55e' : 'transparent', boxShadow: isDone ? '0 0 8px rgba(34,197,94,0.5)' : 'none' }} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: '0.92rem', color: isDone ? '#64748b' : '#f1f5f9', textDecoration: isDone ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span>
                      {right && <span style={{ fontSize: '0.74rem', flexShrink: 0, fontWeight: t.daysOverdue > 0 ? 700 : 500, color: t.daysOverdue > 0 && !isDone ? RED : '#94a3b8' }}>{right}</span>}
                    </button>
                  )
                })}
                {all.length > shown.length && <div style={{ fontSize: '0.72rem', color: '#64748b', paddingTop: '0.45rem' }}>+{all.length - shown.length} more in the full list</div>}
              </div>
            </div>
          )}
        </div>

        <div style={CARD}>
          <div style={{ ...LABEL, color: RED }}>Expiring in 30 days</div>
          {!card ? <div style={{ color: '#64748b', fontSize: '0.85rem', padding: '1rem 0' }}>Loading…</div>
            : card.expiring.length === 0 ? <div style={{ color: '#64748b', fontSize: '0.85rem', padding: '1rem 0' }}>Nothing expires in the next 30 days.</div>
            : card.expiring.slice(0, 5).map(e => {
              const s = expiryStyle(e)
              return (
                <button key={e.id} onClick={() => onQuick('equipment')} style={{ display: 'block', width: '100%', background: 'none', border: 'none', padding: '0.45rem 0 0.35rem', cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', fontSize: '0.9rem', color: '#f1f5f9' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.item}{e.location ? ` · ${e.location}` : ''}</span>
                    <span style={{ color: s.color, fontWeight: 700, fontSize: '0.76rem', flexShrink: 0 }}>{s.label}</span>
                  </span>
                  <span style={{ display: 'block', height: 4, borderRadius: 4, background: 'rgba(148,163,184,0.12)', marginTop: '0.4rem' }}>
                    <span style={{ display: 'block', height: '100%', width: `${Math.round(s.pct * 100)}%`, borderRadius: 4, background: s.color, boxShadow: `0 0 8px ${s.color}` }} />
                  </span>
                </button>
              )
            })}
          {card && card.expiring.length > 5 && <div style={{ fontSize: '0.72rem', color: '#64748b', paddingTop: '0.4rem' }}>+{card.expiring.length - 5} more</div>}
        </div>
      </div>

      {full && card?.setUp && (
        <div style={{ ...CARD, padding: '0.4rem' }}>
          <TaskChecklist groupId={groupId} userId={userId} userEmail={userEmail} userName={userName || undefined} initial={card} />
          <div style={{ textAlign: 'center', padding: '0.4rem' }}>
            <button onClick={() => { setFull(false); load() }} style={{ background: 'none', border: '1px solid rgba(94,234,255,0.3)', color: CYAN, borderRadius: 10, padding: '0.4rem 0.9rem', fontSize: '0.78rem', cursor: 'pointer' }}>Done</button>
          </div>
        </div>
      )}

      {/* Recent cases + pinned answers */}
      <div className="home-grid home-secondary" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '1rem' }}>
        <div style={CARD}>
          <div style={LABEL}>Recent cases</div>
          {cases.length === 0 ? (
            <button onClick={() => onQuick('logcase')} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '0.85rem', padding: '0.3rem 0', cursor: 'pointer', textAlign: 'left' }}>No cases yet. Tap to log one.</button>
          ) : cases.map(c => (
            <button key={c.id} onClick={() => onQuick('cases')} style={{ ...ROW, width: '100%', background: 'none', border: 'none', borderBottom: ROW.borderBottom, cursor: 'pointer', textAlign: 'left', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.9rem', color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.procedure || c.case_number || 'Case'}</span>
              <span style={{ fontSize: '0.72rem', color: '#94a3b8', flexShrink: 0 }}>{c.case_date ? new Date(c.case_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}</span>
            </button>
          ))}
        </div>
        <div style={CARD}>
          <div style={LABEL}>Pinned answers</div>
          {pinned.length === 0 ? (
            <div style={{ color: '#64748b', fontSize: '0.85rem', padding: '0.3rem 0' }}>Pin an answer in History to keep it here.</div>
          ) : pinned.slice(0, 3).map(c => (
            <button key={c.id} onClick={() => onOpenConversation(c)} style={{ ...ROW, width: '100%', background: 'none', border: 'none', borderBottom: ROW.borderBottom, cursor: 'pointer', textAlign: 'left', color: '#f1f5f9', fontSize: '0.9rem' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick launch */}
      <div className="home-quick home-secondary" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.75rem' }}>
        {quick.map(q => (
          <button key={q.action} onClick={() => onQuick(q.action)} style={{ ...CARD, display: 'flex', alignItems: 'center', gap: '0.7rem', padding: '0.8rem', cursor: 'pointer', textAlign: 'left', color: '#e2e8f0' }}>
            <NeonIcon name={q.icon} size={38} />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.88rem', fontWeight: 700 }}>{q.title}</span>
              <span style={{ display: 'block', fontSize: '0.7rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
