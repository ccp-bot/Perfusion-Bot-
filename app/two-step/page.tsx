'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { startSetup, turnOff, twoStepFactor, twoStepNeeds, TWO_STEP_REQUIRED } from '../lib/twoStep'
import CodeStep from '../components/CodeStep'

type View = 'loading' | 'off' | 'setup' | 'on'

export default function TwoStepPage() {
  const [view, setView] = useState<View>('loading')
  const [factorId, setFactorId] = useState('')
  const [setup, setSetup] = useState<{ factorId: string; qr: string; secret: string } | null>(null)
  const [error, setError] = useState('')
  const [justOn, setJustOn] = useState(false)

  async function load() {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { window.location.href = '/login'; return }
      if (await twoStepNeeds() === 'code') { window.location.href = '/login?step=code'; return }
      const id = await twoStepFactor()
      setFactorId(id || '')
      setView(id ? 'on' : 'off')
    } catch (e) { setError((e as Error).message); setView('off') }
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [])

  async function begin() {
    setError('')
    try { setSetup(await startSetup()); setView('setup') } catch (e) { setError((e as Error).message) }
  }
  async function off() {
    if (!confirm('Turn off two-step sign-in? Your password alone will open your account.')) return
    const problem = await turnOff(factorId)
    if (problem) setError(problem); else { setJustOn(false); void load() }
  }

  const text = { color: '#94a3b8', fontSize: '0.88rem', lineHeight: 1.55, margin: '0 0 1.1rem' } as const
  const main = { width: '100%', padding: '0.8rem', borderRadius: '12px', border: 'none', background: '#e63946', color: 'white', fontSize: '0.88rem', fontWeight: 600, cursor: 'pointer' } as const
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh', background: '#080b12', padding: '1.5rem', boxSizing: 'border-box', fontFamily: "'SF Pro Display', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" }}>
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ffffff', letterSpacing: '-0.03em', margin: '0 0 0.75rem' }}>Two-step <span style={{ color: '#e63946' }}>sign-in</span></h1>
        {error && <div role="alert" style={{ color: '#ff6b76', fontSize: '0.8rem', marginBottom: '0.9rem' }}>{error}</div>}
        {view === 'loading' && <p style={text}>Checking your account...</p>}
        {view === 'off' && <>
          <p style={text}>{TWO_STEP_REQUIRED ? 'COR needs a second step to protect patient details.' : 'Add a second step so a stolen password can\'t open your account.'} You will type a 6-digit code from an app on your phone when you sign in. Any authenticator app works, including the one built into iPhone Passwords.</p>
          <button onClick={begin} style={main}>Set it up</button>
        </>}
        {view === 'setup' && setup && <>
          <p style={text}>1. Scan this with your authenticator app.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code for your authenticator app" style={{ display: 'block', width: '190px', height: '190px', margin: '0 auto 1rem', background: '#ffffff', borderRadius: '12px', padding: '8px' }} />
          <p style={text}>On this same phone? Type this key into the app instead: <span style={{ color: '#e2e8f0', wordBreak: 'break-all', fontFamily: 'monospace', userSelect: 'all' }}>{setup.secret}</span></p>
          <p style={{ ...text, marginBottom: '0.6rem' }}>2. Enter the 6-digit code it shows.</p>
          <CodeStep factorId={setup.factorId} button="Turn on" onDone={() => { setSetup(null); setJustOn(true); void load() }} />
        </>}
        {view === 'on' && <>
          <p style={{ ...text, color: '#22c55e' }}>{justOn ? 'Two-step sign-in is now on.' : 'Two-step sign-in is on.'}</p>
          <p style={text}>If you lose your phone, ask whoever runs COR for your team to reset it.</p>
          {!TWO_STEP_REQUIRED && <button onClick={off} style={{ ...main, background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: '#cbd5e1' }}>Turn off</button>}
        </>}
        {/* A full page load, so COR starts fresh with the new sign-in. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        {!(TWO_STEP_REQUIRED && view !== 'on') && <a href="/" style={{ display: 'block', textAlign: 'center', color: '#94a3b8', fontSize: '0.82rem', marginTop: '1.1rem' }}>Back to COR</a>}
      </div>
    </div>
  )
}
