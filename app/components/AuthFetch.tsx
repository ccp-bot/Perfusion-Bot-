'use client'

import { supabase } from '../lib/supabase'
import { twoStepNeeds } from '../lib/twoStep'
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

// Preview-only test switch, so the waiting and error screens can be seen on demand. Open a PREVIEW link (never
// production: the host must contain "-git-" or be localhost) with ?cortest=slow | timeout | offline | server | empty
// and the next chat questions in that tab fail (or wait 25 s) that way. ?cortest=off turns it off.
// For the full-page crash screen, open /preview-crash on a preview link.
function previewTest(): string | null {
  const h = window.location.hostname
  if (!(h.includes('-git-') || h === 'localhost' || h === '127.0.0.1')) return null
  try {
    const q = new URLSearchParams(window.location.search).get('cortest')
    if (q) sessionStorage.setItem('cortest', q === 'off' ? '' : q)
    return sessionStorage.getItem('cortest') || null
  } catch { return null }
}

function fakeChatFailure(mode: string, realFetch: () => Promise<Response>): Promise<Response> {
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
  switch (mode) {
    case 'slow': return wait(25_000).then(realFetch)
    case 'timeout': return wait(3_000).then(() => { throw new DOMException('signal timed out (preview test)', 'TimeoutError') })
    case 'offline': return wait(1_500).then(() => { throw new TypeError('Failed to fetch (preview test)') })
    case 'server': return wait(1_500).then(() => new Response('{"error":"preview test"}', { status: 500, statusText: 'Internal Server Error' }))
    case 'empty': return wait(1_500).then(() => new Response('{}', { status: 200 }))
    default: return realFetch()
  }
}

// When the server says "Please sign in again" (401) for a token we sent, ask Supabase whether the session still
// exists. If it was ended elsewhere (e.g. Log out on another device or browser — Supabase's sign-out ends every
// session of that account), sign this tab out too, so the page goes to the login screen instead of looking
// signed in while every card says "Please sign in again". Network or server errors never sign anyone out.
let checkingSession = false
async function signOutIfSessionEnded() {
  if (checkingSession) return
  checkingSession = true
  try {
    const { error } = await withTimeout(supabase.auth.getUser(), TIMEOUTS.auth, 'Checking your sign-in')
    const status = (error as { status?: number } | null)?.status
    if (error && (status === 401 || status === 403)) { await supabase.auth.signOut({ scope: 'local' }); return }
    if (error) return
    // The session is fine but the server wants the second step (app/lib/twoStep.ts).
    const needs = await twoStepNeeds()
    if (needs === 'code' && window.location.pathname !== '/login') window.location.href = '/login?step=code'
    if (needs === 'setup' && window.location.pathname !== '/two-step') window.location.href = '/two-step'
  } catch { /* couldn't check — leave the session alone */ }
  finally { checkingSession = false }
}

if (typeof window !== 'undefined' && !window.__corAuthFetch) {
  window.__corAuthFetch = true
  const original = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = ownApiPath(input)
    if (!path) return original(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    let addedToken = false
    if (!headers.has('authorization')) {
      try {
        // refreshes an expired token; capped so a stalled refresh can't hold up the request
        const { data: { session } } = await withTimeout(supabase.auth.getSession(), TIMEOUTS.auth, 'Checking your sign-in')
        if (session?.access_token) { headers.set('Authorization', `Bearer ${session.access_token}`); addedToken = true }
      } catch { /* not signed in (or the check timed out) — send without a token; the route answers 401 */ }
    }
    const outer = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const send = () => original(input, { ...init, headers, signal: timeoutSignal(apiTimeoutFor(path), outer) }).then(res => {
      if (res.status === 401 && addedToken) void signOutIfSessionEnded()
      return res
    })
    const test = path === '/api/chat' ? previewTest() : null
    return test ? fakeChatFailure(test, send) : send()
  }
}

export default function AuthFetch() { return null }
