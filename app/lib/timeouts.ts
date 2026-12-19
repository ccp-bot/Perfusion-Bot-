// Time limits for every network step (audit item F3). Without them a stalled Supabase / OpenAI / API call
// just hangs until Vercel kills the function at 300 s, and the browser spins forever.
// No imports, so it works on the server (API routes, supabase-js) and in the browser (AuthFetch, login).

export const TIMEOUTS = {
  /** One Supabase database call (REST / RPC) from the server or the browser. */
  db: 20_000,
  /** Supabase sign-in / session / token refresh. */
  auth: 15_000,
  /** Supabase Storage (file uploads/downloads can be big). */
  storage: 60_000,
  /** One OpenAI embeddings call. */
  embedding: 20_000,
  /** Browser → our own /api route, the default. */
  api: 20_000,
  /** Browser → an /api route that runs AI or file work (upload + indexing, transcribe, teach, exports...). */
  apiSlow: 120_000,
  /** Browser → /api/chat. Claude answers can legitimately take a couple of minutes (100 s × 1 retry + answer
   *  check). Kept just under Vercel's 300 s function limit so the browser never waits longer than the server can. */
  chat: 290_000,
} as const

/** /api routes that run Claude/OpenAI or heavy file work, so they get TIMEOUTS.apiSlow instead of TIMEOUTS.api. */
const SLOW_API = [
  '/api/upload', '/api/transcribe', '/api/teach', '/api/critique', '/api/notes', '/api/inventory/identify',
  '/api/whatsapp-times', '/api/export', '/api/daily-tasks/export', '/api/global-library', '/api/checklists',
  '/api/document', '/api/logbook', '/api/cases', '/api/admin', '/api/account',
]

/** How long the browser waits for one of our /api routes. */
export function apiTimeoutFor(pathname: string): number {
  if (pathname === '/api/chat' || pathname.startsWith('/api/chat/')) return TIMEOUTS.chat
  // daily-tasks talks to Claude for typed updates too, but its own branch is capped at 30 s on the server
  if (SLOW_API.some(p => pathname === p || pathname.startsWith(p + '/'))) return TIMEOUTS.apiSlow
  return TIMEOUTS.api
}

/** How long one supabase-js request may take, by which Supabase service it hits. */
export function supabaseTimeoutFor(url: string): number {
  if (url.includes('/storage/v1/')) return TIMEOUTS.storage
  if (url.includes('/auth/v1/')) return TIMEOUTS.auth
  return TIMEOUTS.db
}

/** A signal that aborts after `ms`, or earlier if `outer` aborts. The abort reason is a DOMException named
 *  "TimeoutError" for the time limit, so callers can tell "too slow" from "cancelled". */
export function timeoutSignal(ms: number, outer?: AbortSignal | null): AbortSignal {
  const timer = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : manualTimeout(ms)
  if (!outer) return timer
  const anyOf = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any
  if (typeof anyOf === 'function') return anyOf.call(AbortSignal, [outer, timer])
  // Older Safari (< 17.4): combine by hand
  const ctrl = new AbortController()
  const stop = (s: AbortSignal) => { if (!ctrl.signal.aborted) ctrl.abort(s.reason) }
  if (outer.aborted) stop(outer); else outer.addEventListener('abort', () => stop(outer), { once: true })
  timer.addEventListener('abort', () => stop(timer), { once: true })
  return ctrl.signal
}

function manualTimeout(ms: number): AbortSignal {
  const ctrl = new AbortController()
  setTimeout(() => ctrl.abort(new DOMException(`Timed out after ${ms} ms`, 'TimeoutError')), ms)
  return ctrl.signal
}

function urlOf(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}

/** A fetch for supabase-js `global.fetch`: every request gets a time limit by Supabase service. */
export function supabaseFetch(base?: typeof fetch): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const outer = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    return (base ?? globalThis.fetch)(input, { ...init, signal: timeoutSignal(supabaseTimeoutFor(urlOf(input)), outer) })
  }) as typeof fetch
}

/** Error thrown by withTimeout when the time limit is hit first. */
export class StepTimeoutError extends Error {
  step: string
  ms: number
  constructor(step: string, ms: number) {
    super(`${step} took longer than ${Math.round(ms / 1000)} seconds`)
    this.name = 'TimeoutError'
    this.step = step
    this.ms = ms
  }
}

/** Race a promise against a time limit (for steps that don't take an AbortSignal, e.g. supabase.auth calls). */
export function withTimeout<T>(p: Promise<T>, ms: number, step: string): Promise<T> {
  let t: ReturnType<typeof setTimeout>
  return Promise.race([
    p,
    new Promise<never>((_, reject) => { t = setTimeout(() => reject(new StepTimeoutError(step, ms)), ms) }),
  ]).finally(() => clearTimeout(t))
}

/** True when an error came from one of these time limits (fetch abort or withTimeout). */
export function isTimeoutError(e: unknown): boolean {
  const err = e as { name?: string; message?: string; cause?: { name?: string } } | null
  if (!err) return false
  if (err.name === 'TimeoutError' || err instanceof StepTimeoutError) return true
  // supabase-js wraps the abort: AuthRetryableFetchError / { message: 'TimeoutError: ...' }
  const msg = String(err.message || err)
  return /TimeoutError|timed out|signal timed out/i.test(msg) || err.cause?.name === 'TimeoutError'
}
