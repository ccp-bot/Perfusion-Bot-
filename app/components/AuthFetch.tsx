'use client'

import { supabase } from '../lib/supabase'

// Adds the signed-in user's Supabase access token (Authorization: Bearer …) to every same-origin /api/ request,
// so API routes can verify who is calling (app/lib/auth.ts) instead of trusting a userId/email in the body.
// Runs once, at module load in the browser, before any page code fetches. Requests that already carry an
// Authorization header are left alone.

declare global { interface Window { __corAuthFetch?: boolean } }

function isOwnApi(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const u = new URL(raw, window.location.href)
    return u.origin === window.location.origin && u.pathname.startsWith('/api/')
  } catch { return false }
}

if (typeof window !== 'undefined' && !window.__corAuthFetch) {
  window.__corAuthFetch = true
  const original = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isOwnApi(input)) return original(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (!headers.has('authorization')) {
      try {
        const { data: { session } } = await supabase.auth.getSession() // refreshes an expired token
        if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`)
      } catch { /* not signed in — send without a token */ }
    }
    return original(input, { ...init, headers })
  }
}

export default function AuthFetch() { return null }
