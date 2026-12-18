import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'

// Server-side caller check. API routes must decide WHO is calling from the signed-in session, never from a
// userId / email / role sent in the request (anyone can type those).
//
// The browser sends its Supabase access token as `Authorization: Bearer <token>` on every /api call
// (app/components/AuthFetch.tsx adds it). Here we verify that token with Supabase and read the role from
// group_members.
//
// Scripts outside the app (e.g. IFU uploads) authenticate one of two ways:
//   1. Bearer <Supabase access token> of a signed-in user (sign in with the Supabase auth API), or
//   2. Bearer <SUPABASE_SERVICE_ROLE_KEY> — server-to-server only; acts as the platform owner.
//      Whoever holds that key already has full database access, so this grants nothing new.

export const SUPER_OWNER = 'cliftonmarschel@gmail.com'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

/** Service-role client for server-side reads/writes (falls back to anon if the key isn't configured). */
export const serverDb: SupabaseClient = createClient(url, serviceKey || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})

export interface Caller {
  id: string | null        // auth user id (null for the service-key script caller)
  email: string            // verified, lowercased
  isPlatformOwner: boolean
  viaServiceKey: boolean
}

function bearer(req: Request): string {
  return (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
}

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** The verified caller, or null when there is no valid session token. */
export async function getCaller(req: Request): Promise<Caller | null> {
  const token = bearer(req)
  if (!token) return null
  if (serviceKey && sameSecret(token, serviceKey)) {
    return { id: null, email: SUPER_OWNER, isPlatformOwner: true, viaServiceKey: true }
  }
  try {
    const { data, error } = await serverDb.auth.getUser(token)
    if (error || !data?.user?.email) return null
    const email = data.user.email.toLowerCase()
    return { id: data.user.id, email, isPlatformOwner: email === SUPER_OWNER, viaServiceKey: false }
  } catch {
    return null
  }
}

export const unauthorized = () =>
  NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
export const forbidden = (msg = 'Not authorized') =>
  NextResponse.json({ error: msg }, { status: 403 })

export type GroupRole = 'owner' | 'admin' | 'worker' | null

/** The caller's role in a group, from group_members (by user id or verified email). Platform owner = 'owner'. */
export async function getGroupRole(caller: Caller, groupId: string | null | undefined): Promise<GroupRole> {
  if (!groupId) return null
  if (caller.isPlatformOwner) return 'owner'
  const rows: { role: string }[] = []
  if (caller.id) {
    const { data } = await serverDb.from('group_members').select('role').eq('group_id', groupId).eq('user_id', caller.id)
    rows.push(...(data || []))
  }
  const { data: byEmail } = await serverDb.from('group_members').select('role').eq('group_id', groupId).ilike('email', caller.email.replace(/[\\%_]/g, '\\$&'))
  rows.push(...(byEmail || []))
  if (rows.some(r => r.role === 'owner')) return 'owner'
  if (rows.some(r => r.role === 'admin')) return 'admin'
  if (rows.length) return 'worker'
  return null
}

export const isManager = (role: GroupRole) => role === 'owner' || role === 'admin'
