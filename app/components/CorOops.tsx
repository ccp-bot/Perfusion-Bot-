'use client'

/**
 * CorOops — COR's "something went wrong" card.
 *
 * Light, perfusion-flavored headline, then a plain sentence that says exactly what failed (time limit, no
 * connection, server error, empty answer), the technical detail in small grey text, and a Try again button.
 * The joke never replaces the facts.
 *
 * Used in chat (variant "inline", inside COR's message bubble) and by app/error.tsx / app/global-error.tsx
 * (variant "page", full screen) when a screen crashes.
 */

export type FailureKind = 'timeout' | 'offline' | 'server' | 'empty' | 'crash'

export interface Failure {
  kind: FailureKind
  /** Technical detail shown in grey, e.g. "HTTP 504" or "TimeoutError: signal timed out". */
  detail?: string
  /** Seconds COR waited before giving up (timeouts). */
  seconds?: number
}

function waited(sec: number) {
  if (sec < 60) return `${sec} seconds`
  const m = Math.floor(sec / 60), s = sec % 60
  return `${m} min${s ? ` ${s} s` : ''}`
}

const COPY: Record<FailureKind, { title: string; what: (f: Failure) => string }> = {
  timeout: {
    title: 'That case ran long.',
    what: f => `COR waited ${f.seconds ? waited(f.seconds) : 'too long'} without getting an answer, so it stopped instead of spinning forever. The server may be busy.`,
  },
  offline: {
    title: 'Somebody kinked the line.',
    what: () => 'COR couldn\u2019t reach its server. Check your Wi\u2011Fi or cell signal.',
  },
  server: {
    title: 'Air in the line.',
    what: () => 'COR\u2019s server hit an error while working on this.',
  },
  empty: {
    title: 'Came off bypass a little early.',
    what: () => 'COR started on this answer, but it came back empty.',
  },
  crash: {
    title: 'Well, that\u2019s not on the checklist.',
    what: () => 'Something on this screen broke. Nothing you saved is lost.',
  },
}

export default function CorOops({
  failure,
  onRetry,
  retryDisabled,
  variant = 'inline',
  secondary,
}: {
  failure: Failure
  onRetry?: () => void
  retryDisabled?: boolean
  variant?: 'inline' | 'page'
  /** Optional second button, e.g. { label: 'Go to Home', href: '/' } on the full-page error. */
  secondary?: { label: string; href: string }
}) {
  const copy = COPY[failure.kind] || COPY.server
  const page = variant === 'page'
  return (
    <div className={`oops ${page ? 'oops-page' : 'oops-inline'}`} role="alert">
      <div className="oops-bot" aria-hidden="true">
        <div className="oops-head">
        <img src="/cor-avatar.png" alt="" draggable={false} />
        {/* a bandage on COR's forehead */}
        <svg className="oops-bandaid" viewBox="0 0 60 22">
          <rect x="1" y="1" width="58" height="20" rx="10" fill="#e8b98a" stroke="#c98f5c" strokeWidth="1.5" />
          <rect x="21" y="3.5" width="18" height="15" rx="3" fill="#f6dcc0" />
          <circle cx="26" cy="8" r="1" fill="#c98f5c" /><circle cx="34" cy="8" r="1" fill="#c98f5c" />
          <circle cx="30" cy="11" r="1" fill="#c98f5c" />
          <circle cx="26" cy="14" r="1" fill="#c98f5c" /><circle cx="34" cy="14" r="1" fill="#c98f5c" />
          <circle cx="9" cy="8" r=".9" fill="#c98f5c" /><circle cx="13" cy="13" r=".9" fill="#c98f5c" />
          <circle cx="47" cy="9" r=".9" fill="#c98f5c" /><circle cx="51" cy="14" r=".9" fill="#c98f5c" />
        </svg>
        </div>
        <svg className="oops-line" viewBox="0 0 120 24">
          {/* an EKG trace that slowly fades to a flat line */}
          <path className="oops-ekg" d="M2 12 H10 L13 2 L17 22 L20 12 H32 L35 5 L38 19 L41 12 H53 L55 8.5 L57 15.5 L59 12 H69 L70 10.5 L71 13.5 L72 12 H118" fill="none" stroke="#2de2e6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="oops-body">
        <div className="oops-title">{copy.title}</div>
        <div className="oops-what">{copy.what(failure)}</div>
        <div className="oops-safe">{page ? 'Tap Try again to reload this screen.' : 'Your question is still here. Tap Try again to send it again.'}</div>
        {failure.detail ? <div className="oops-detail">What went wrong: {failure.detail}</div> : null}
        <div className="oops-actions">
          {onRetry && (
            <button className="oops-retry" onClick={onRetry} disabled={retryDisabled}>
              <span aria-hidden="true">&#8635;</span> Try again
            </button>
          )}
          {secondary && <a className="oops-secondary" href={secondary.href}>{secondary.label}</a>}
        </div>
      </div>

      <style>{`
        .oops { display:flex; gap:14px; align-items:flex-start; font-family:'SF Pro Display',-apple-system,BlinkMacSystemFont,system-ui,sans-serif; white-space:normal; }
        .oops-page { flex-direction:column; align-items:center; text-align:center; gap:18px; max-width:440px; margin:0 auto; }
        .oops-bot { position:relative; flex:none; width:64px; }
        .oops-page .oops-bot { width:150px; }
        .oops-head { position:relative; animation:oopsTilt 3.2s ease-in-out infinite; transform-origin:50% 80%; }
        .oops-bot img { width:100%; display:block; }
        .oops-bandaid { position:absolute; left:27%; top:29%; width:34%; height:auto; transform:rotate(-24deg); filter:drop-shadow(0 1px 1px rgba(0,0,0,.35)); }
        .oops-line { width:100%; height:auto; margin-top:2px; overflow:visible; }
        .oops-ekg { stroke-dasharray:190; stroke-dashoffset:190; animation:oopsEkg 6s linear forwards; filter:drop-shadow(0 0 3px rgba(45,226,230,.6)); }
        .oops-title { font-size:.98rem; font-weight:700; color:#f1f5f9; margin-bottom:.25rem; }
        .oops-page .oops-title { font-size:1.35rem; }
        .oops-what { font-size:.86rem; color:#cbd5e1; line-height:1.55; }
        .oops-safe { font-size:.8rem; color:#94a3b8; margin-top:.35rem; line-height:1.5; }
        .oops-detail { font-size:.7rem; color:#64748b; margin-top:.45rem; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; word-break:break-word; }
        .oops-actions { display:flex; gap:.6rem; margin-top:.75rem; flex-wrap:wrap; }
        .oops-page .oops-actions { justify-content:center; }
        .oops-retry { display:inline-flex; align-items:center; gap:.4rem; background:#e63946; color:#fff; border:none; border-radius:999px; padding:.5rem 1.1rem; font-size:.84rem; font-weight:600; cursor:pointer; min-height:40px; }
        .oops-retry:disabled { background:#2d3748; color:#94a3b8; cursor:not-allowed; }
        .oops-retry span { font-size:1rem; line-height:1; }
        .oops-secondary { display:inline-flex; align-items:center; color:#cbd5e1; border:1px solid rgba(255,255,255,.14); border-radius:999px; padding:.5rem 1.1rem; font-size:.84rem; text-decoration:none; min-height:40px; box-sizing:border-box; }
        @keyframes oopsTilt { 0%,100% { transform:rotate(-7deg); } 50% { transform:rotate(5deg); } }
        @keyframes oopsEkg { to { stroke-dashoffset:0; } }
                @media (prefers-reduced-motion: reduce) { .oops-head { animation:none; } .oops-ekg { animation:none; stroke-dashoffset:0; } }
      `}</style>
    </div>
  )
}

/** Turn a failed /api request into a Failure for CorOops. Pass the thrown error, or the Response when the
 *  request finished but brought back no answer. `startedAt` = Date.now() when the request began. */
export function describeFailure(problem: unknown, startedAt?: number): Failure {
  const seconds = startedAt ? Math.round((Date.now() - startedAt) / 1000) : undefined
  if (typeof Response !== 'undefined' && problem instanceof Response) {
    const st = problem.status
    if (st === 504 || st === 408) return { kind: 'timeout', detail: `HTTP ${st} (the server ran out of time)`, seconds }
    if (st === 401) return { kind: 'server', detail: 'HTTP 401 (your sign-in has expired: log out and back in)' }
    if (problem.ok) return { kind: 'empty', detail: `HTTP ${st}, but no answer text came back` }
    return { kind: 'server', detail: `HTTP ${st}${problem.statusText ? ' ' + problem.statusText : ''}` }
  }
  const e = problem as { name?: string; message?: string } | null
  const name = String(e?.name || 'Error')
  const msg = String(e?.message || e || '')
  const detail = msg ? `${name}: ${msg}` : name
  if (name === 'TimeoutError' || /timed out|TimeoutError/i.test(msg)) return { kind: 'timeout', detail, seconds }
  if ((typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed|network/i.test(msg))
    return { kind: 'offline', detail }
  return { kind: 'server', detail }
}
