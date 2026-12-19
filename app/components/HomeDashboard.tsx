'use client'

// Home screen for hospital members (Dec 2026 redesign): COR-H greeting, today's checklist
// (the same tap-to-check card chat shows), pinned answers and quick-launch tiles.
// Free users don't see this — their Home is the "Hello, I am COR" screen.

import TaskChecklist from './TaskChecklist'
import NeonIcon, { NeonName } from './NeonIcon'

type PinnedConv = { id: number | string; title: string }

const CARD: React.CSSProperties = {
  background: 'linear-gradient(160deg, rgba(94,234,255,0.05), rgba(13,17,23,0.92) 40%)',
  border: '1px solid rgba(94,234,255,0.18)', borderRadius: '16px', boxShadow: '0 0 18px rgba(94,234,255,0.05)',
}
const LABEL: React.CSSProperties = { fontSize: '0.66rem', letterSpacing: '0.14em', fontWeight: 700, color: '#5eeaff', textTransform: 'uppercase' }

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function HomeDashboard({ groupId, groupName, userId, userEmail, userName, pinned, onOpenConversation, onQuick }: {
  groupId: string
  groupName?: string | null
  userId?: string
  userEmail?: string
  userName?: string | null
  pinned: PinnedConv[]
  onOpenConversation: (conv: PinnedConv) => void
  onQuick: (action: 'ask' | 'logcase' | 'equipment' | 'schedule') => void
}) {
  const first = (userName || '').trim().split(/\s+/)[0]
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
  const quick: { icon: NeonName; title: string; sub: string; action: 'ask' | 'logcase' | 'equipment' | 'schedule' }[] = [
    { icon: 'Ask', title: 'Ask a protocol', sub: 'With the exact source', action: 'ask' },
    { icon: 'Log', title: 'Log a case', sub: 'Talk, COR fills it in', action: 'logcase' },
    { icon: 'Equipment', title: 'Equipment', sub: 'Dates, tags, inventory', action: 'equipment' },
    { icon: 'Schedule', title: 'Schedule', sub: 'Who’s on call', action: 'schedule' },
  ]
  return (
    <div className="home-dash" style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.9rem', paddingBottom: '0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <img className="home-corh" src="/cor-h.webp" alt="COR-H" style={{ height: '92px', width: 'auto', flexShrink: 0, filter: 'drop-shadow(0 0 12px rgba(94,234,255,0.35))', animation: 'bob 2.6s ease-in-out infinite' }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.68rem', letterSpacing: '0.14em', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>{today}{groupName ? ` · ${groupName}` : ''}</div>
          <div className="home-title" style={{ fontSize: '1.55rem', fontWeight: 800, color: '#f1f5f9', margin: '0.2rem 0 0', letterSpacing: '-0.01em' }}>{greeting()}{first ? `, ${first}` : ''}.</div>
          <div style={{ fontSize: '0.85rem', color: '#94a3b8', marginTop: '0.2rem' }}>Here&rsquo;s what&rsquo;s on for today.</div>
        </div>
      </div>

      <div style={{ ...CARD, padding: '0.4rem' }}>
        <TaskChecklist groupId={groupId} userId={userId} userEmail={userEmail} userName={userName || undefined} initial={null} />
      </div>

      {pinned.length > 0 && (
        <div style={{ ...CARD, padding: '0.85rem 1rem' }}>
          <div style={LABEL}>Pinned answers</div>
          {pinned.slice(0, 4).map(c => (
            <button key={c.id} onClick={() => onOpenConversation(c)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderTop: '1px solid rgba(94,234,255,0.08)', padding: '0.55rem 0', marginTop: '0.35rem', color: '#e2e8f0', fontSize: '0.85rem', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</button>
          ))}
        </div>
      )}

      <div className="home-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.6rem' }}>
        {quick.map(q => (
          <button key={q.action} onClick={() => onQuick(q.action)} style={{ ...CARD, display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.65rem', cursor: 'pointer', textAlign: 'left', color: '#e2e8f0', minWidth: 0 }}>
            <NeonIcon name={q.icon} size={34} />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700 }}>{q.title}</span>
              <span style={{ display: 'block', fontSize: '0.66rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
