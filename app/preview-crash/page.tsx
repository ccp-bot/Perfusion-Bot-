'use client'

import { useEffect, useState } from 'react'

// Preview-only: crashes on purpose so the full-page error screen (app/error.tsx) can be seen.
// Does nothing on production (the host must contain "-git-" or be localhost).
export default function PreviewCrash() {
  const [boom, setBoom] = useState(false)
  useEffect(() => {
    const h = window.location.hostname
    if (h.includes('-git-') || h === 'localhost' || h === '127.0.0.1') setBoom(true)
  }, [])
  if (boom) throw new Error('Preview test crash: this screen broke on purpose so you can see the error page.')
  return <div style={{ color: '#94a3b8', padding: '2rem', fontFamily: 'system-ui' }}>The test crash only works on preview links.</div>
}
