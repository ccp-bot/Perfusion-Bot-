'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

interface Entry { id: number; at: string; email: string; action: string; area: string; record_ids: string[]; status: number }

const AREA: Record<string, string> = {
  'cases': 'cases', 'case-events': 'case timeline', 'logbook': 'logbook', 'chat': 'a question to COR', 'chat-history': 'chat history',
  'notes': 'notes', 'documents': 'a document', 'export': 'a download', 'upload': 'an upload', 'checklists': 'checklist files', 'voice': 'a voice note',
  'team-chat': 'team chat times', 'answer-review': 'an answer review', 'reports': 'reports', 'teach': 'taught rules', 'control-center': 'Control Center',
  'team-members': 'team members', 'users': 'user accounts', 'account': 'their account', 'access-log': 'this access record',
}
const DID: Record<string, string> = { view: 'Viewed', create: 'Added', change: 'Changed', delete: 'Deleted' }

function what(e: Entry): string {
  if (e.area === 'chat') return 'Asked COR a question'
  return `${DID[e.action] || e.action} ${AREA[e.area] || e.area}`
}

export default function AccessLogPage() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [more, setMore] = useState(false)
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'loading' | 'ready' | string>('loading')

  async function load(before?: number, who = email) {
    setState('loading')
    try {
      const groupId = new URLSearchParams(window.location.search).get('groupId')
      const q = new URLSearchParams()
      if (groupId) q.set('groupId', groupId)
      if (who.trim()) q.set('email', who.trim())
      if (before) q.set('before', String(before))
      const res = await fetch(`/api/access-log?${q}`)
      const data = await res.json()
      if (!res.ok) { setState(data.error || 'Could not load the access record.'); return }
      setEntries(old => before ? [...old, ...data.entries] : data.entries)
      setMore(data.more)
      setState('ready')
    } catch { setState('Could not load the access record. Please try again.') }
  }
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => { if (data.session) void load(); else window.location.href = '/login' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cell = { padding: '0.6rem 0.7rem', borderBottom: '1px solid rgba(255,255,255,0.07)', textAlign: 'left', verticalAlign: 'top' } as const
  return (
    <div style={{ height: '100dvh', overflowY: 'auto', background: '#080b12', color: '#e2e8f0', padding: '1.5rem 1rem', boxSizing: 'border-box', fontFamily: "'SF Pro Display', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" }}>
      <div style={{ maxWidth: '860px', margin: '0 auto' }}>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" style={{ color: '#94a3b8', fontSize: '0.82rem' }}>Back to COR</a>
        <h1 style={{ fontSize: '1.5rem', letterSpacing: '-0.03em', margin: '0.6rem 0 0.3rem', color: '#ffffff' }}>Access <span style={{ color: '#e63946' }}>record</span></h1>
        <p style={{ color: '#94a3b8', fontSize: '0.88rem', margin: '0 0 1rem' }}>Who viewed or changed information in COR, newest first. It never shows patient details and can&apos;t be edited.</p>
        <form onSubmit={e => { e.preventDefault(); void load() }} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
          <input type="email" aria-label="Email" placeholder="Show one person: email" value={email} onChange={e => setEmail(e.target.value)} style={{ flex: 1, minWidth: 0, padding: '0.65rem 0.8rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#e2e8f0', fontSize: '1rem' }} />
          <button style={{ padding: '0.65rem 1.1rem', borderRadius: '10px', border: 'none', background: '#e63946', color: '#ffffff', fontWeight: 600 }}>Show</button>
        </form>
        {state !== 'loading' && state !== 'ready' && <p role="alert" style={{ color: '#ff6b76' }}>{state}</p>}
        {state === 'ready' && entries.length === 0 && <p style={{ color: '#94a3b8' }}>Nothing recorded yet.</p>}
        {entries.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead><tr style={{ color: '#94a3b8' }}><th style={cell}>When</th><th style={cell}>Who</th><th style={cell}>What</th></tr></thead>
              <tbody>
                {entries.map(e => (
                  <tr key={e.id}>
                    <td style={{ ...cell, minWidth: '6.2rem' }}>{new Date(e.at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                    <td style={{ ...cell, overflowWrap: 'anywhere', minWidth: '7rem' }}>{e.email}</td>
                    <td style={cell}>
                      {what(e)}{e.status >= 400 && <span style={{ color: '#fbbf24' }}> ({e.status === 403 ? 'refused' : 'did not work'})</span>}
                      {e.record_ids.length > 0 && <div style={{ color: '#7c8aa0', fontSize: '0.74rem', wordBreak: 'break-all' }}>Record {e.record_ids.slice(0, 3).join(', ')}{e.record_ids.length > 3 ? ` and ${e.record_ids.length - 3} more` : ''}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {state === 'loading' && <p style={{ color: '#94a3b8' }}>Loading...</p>}
        {more && state === 'ready' && <button onClick={() => void load(entries[entries.length - 1].id)} style={{ marginTop: '1rem', width: '100%', padding: '0.7rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#e2e8f0' }}>Show older</button>}
      </div>
    </div>
  )
}
