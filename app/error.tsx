'use client' // Error boundaries must be Client Components

import { useEffect } from 'react'
import CorOops from './components/CorOops'

// COR's "something went wrong" page: shown when a screen crashes while it renders. Funny headline, but it
// always says what broke (the error message, or the error id Vercel logs) and offers Try again.
export default function Error({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => { console.error('[COR crash]', error) }, [error])
  const detail = [error?.message, error?.digest ? `error id ${error.digest}` : ''].filter(Boolean).join(' · ')
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#080b12', padding: '2rem 1.25rem', boxSizing: 'border-box' }}>
      <CorOops variant="page" failure={{ kind: 'crash', detail }} onRetry={() => unstable_retry()} secondary={{ label: 'Back to COR', href: '/' }} />
    </div>
  )
}
