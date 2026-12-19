'use client'

import { supabase } from '../lib/supabase'
import { apiTimeoutFor, timeoutSignal, withTimeout, TIMEOUTS } from '../lib/timeouts'

// Adds the signed-in user's Supabase access token (Authorization: Bearer …) to every same-origin /api/ request,
// so API routes can verify who is calling (app/lib/auth.ts) instead of trusting a userId/email in the body.
// Runs once, at module load in the browser, before any page code fetches. Requests that already carry an
// Authorization header are left alone.
// Every /api/ request also gets a time limit (app/lib/timeouts.ts: 20 s by default, 2 min for AI/file routes,
// ~5 min for /api/chat), so a stalled request ends in a clear error instead of an endless spinner.

declare global { interface Window { __corAuthFetch?: boolean } }

function ownApiPath(input: RequestInfo | URL): string | null {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const u = new URL(raw, window.location.href)
    return u.origin === window.location.origin && u.pathname.startsWith('/api/') ? u.pathname : null
  } catch { return null }
}

if (typeof window !== 'undefined' && !window.__corAuthFetch) {
  window.__corAuthFetch = true
  const original = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = ownApiPath(input)
    if (!path) return original(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (!headers.has('authorization')) {
      try {
        // refreshes an expired token; capped so a stalled refresh can't hold up the request
        const { data: { session } } = await withTimeout(supabase.auth.getSession(), TIMEOUTS.auth, 'Checking your sign-in')
        if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`)
      } catch { /* not signed in (or the check timed out) — send without a token; the route answers 401 */ }
    }
    const outer = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    return original(input, { ...init, headers, signal: timeoutSignal(apiTimeoutFor(path), outer) })
  }
}

export default function AuthFetch() { return null }
