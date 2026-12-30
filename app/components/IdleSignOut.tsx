'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { idleLimitMs, idleState, markActive, readLastActive, WARN_MS } from '../lib/idle'

// Signs this device out after a stretch without use, so a shared hospital computer doesn't stay open.
// Rules and the on/off setting: app/lib/idle.ts. The time of last use is shared by every COR tab on the device
// and kept when COR is closed, so reopening it hours later asks for the password again.

export default function IdleSignOut() {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)

  useEffect(() => {
    // The reset link signs people in by itself; an old "last used" time must not undo that.
    if (window.location.pathname.startsWith('/reset-password')) { markActive(); return }
    const limit = () => idleLimitMs(process.env.NEXT_PUBLIC_IDLE_MINUTES, window.location.pathname)
    if (!limit()) return

    let known = false, signedIn = false, leaving = false, lastMark = 0
    async function leave() {
      if (leaving) return
      leaving = true
      try { await supabase.auth.signOut({ scope: 'local' }) } catch { /* go to the login page anyway */ }
      window.location.href = '/login?why=idle'
    }
    function check() {
      if (!signedIn || leaving) { setSecondsLeft(null); return }
      const last = readLastActive()
      if (last === null) { markActive(); return }
      const now = Date.now(), state = idleState(last, now, limit())
      if (state === 'expired') { void leave(); return }
      setSecondsLeft(state === 'warn' ? Math.ceil((limit() - (now - last)) / 1000) : null)
    }
    function used() {
      const now = Date.now()
      // Waking a device that sat too long is not "use": sign out first.
      // (Until the session has loaded, assume someone is signed in, so a quick tap can't reset an old time.)
      if (idleState(readLastActive(), now, limit()) === 'expired' && (signedIn || !known)) { if (known) void leave(); return }
      if (now - lastMark < 1_000) return
      lastMark = now
      markActive(now)
      setSecondsLeft(null)
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => { known = true; signedIn = !!session; check() })
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach(e => window.addEventListener(e, used, { passive: true, capture: true }))
    const back = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pageshow', back)
    const timer = setInterval(check, 1_000)
    return () => {
      subscription.unsubscribe()
      events.forEach(e => window.removeEventListener(e, used, { capture: true }))
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('pageshow', back)
      clearInterval(timer)
    }
  }, [])

  if (secondsLeft === null || secondsLeft > WARN_MS / 1000) return null
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="idle-title" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(8,11,18,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', fontFamily: "'SF Pro Display', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" }}>
      <div style={{ background: '#0d1117', border: '1px solid rgba(94,234,255,0.35)', borderRadius: '16px', padding: '1.5rem', maxWidth: '340px', textAlign: 'center' }}>
        <div id="idle-title" style={{ color: '#ffffff', fontWeight: 700, fontSize: '1.1rem', marginBottom: '0.5rem' }}>Still there?</div>
        <div style={{ color: '#94a3b8', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '1.25rem' }}>COR will sign out in {secondsLeft} seconds to keep patient details private.</div>
        <button autoFocus onClick={() => { markActive(); setSecondsLeft(null) }} style={{ width: '100%', padding: '0.8rem', borderRadius: '12px', border: 'none', background: '#e63946', color: '#ffffff', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer' }}>Stay signed in</button>
      </div>
    </div>
  )
}
