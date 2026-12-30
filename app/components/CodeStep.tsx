'use client'

import { useState } from 'react'
import { enterCode } from '../lib/twoStep'

/** The 6-digit code box, shared by sign-in, password reset and two-step setup. */
export default function CodeStep({ onDone, factorId, button = 'Continue' }: { onDone: () => void; factorId?: string; button?: string }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (busy || code.length !== 6) return
    setBusy(true); setError('')
    const problem = await enterCode(code, factorId)
    if (!problem) { onDone(); return }
    setError(problem); setCode(''); setBusy(false)
  }

  const ready = code.length === 6 && !busy
  return (
    <div>
      <input
        inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code" placeholder="123456" autoFocus
        value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={e => e.key === 'Enter' && submit()}
        style={{ width: '100%', padding: '0.8rem 1rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#e2e8f0', fontSize: '1.3rem', letterSpacing: '0.35em', textAlign: 'center', outline: 'none', marginBottom: '1rem', boxSizing: 'border-box' }}
      />
      {error && <div role="alert" style={{ color: '#ff6b76', fontSize: '0.8rem', marginBottom: '0.75rem', padding: '0.5rem 0.75rem', background: 'rgba(230,57,70,0.08)', borderRadius: '8px', border: '1px solid rgba(230,57,70,0.2)' }}>{error}</div>}
      <button onClick={submit} disabled={!ready} style={{ width: '100%', padding: '0.8rem', borderRadius: '12px', border: 'none', background: ready ? '#e63946' : '#2d3748', color: 'white', fontSize: '0.88rem', fontWeight: 600, cursor: ready ? 'pointer' : 'not-allowed' }}>{busy ? 'Checking...' : button}</button>
    </div>
  )
}
