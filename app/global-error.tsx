'use client' // Error boundaries must be Client Components

import CorOops from './components/CorOops'

// Last-resort error page, used when the root layout itself fails (it replaces the whole document, so it
// brings its own <html>/<body>). Same COR error card as app/error.tsx.
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  const detail = [error?.message, error?.digest ? `error id ${error.digest}` : ''].filter(Boolean).join(' · ')
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#080b12' }}>
        <title>COR - Something went wrong</title>
        <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1.25rem', boxSizing: 'border-box' }}>
          <CorOops variant="page" failure={{ kind: 'crash', detail }} onRetry={() => unstable_retry()} secondary={{ label: 'Back to COR', href: '/' }} />
        </div>
      </body>
    </html>
  )
}
