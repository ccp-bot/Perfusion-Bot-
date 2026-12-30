import { supabaseFetch } from './timeouts'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createHmac, timingSafeEqual } from 'crypto'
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
  auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: supabaseFetch() },
})

export interface Caller {
  id: string | null        // auth user id (null for the service-key script caller)
  email: string            // verified, lowercased
  isPlatformOwner: boolean
  viaServiceKey: boolean
}

// Who each request turned out to be, so the access log (accessLog.ts) needn't ask the sign-in service again.
const callers = new WeakMap<Request, Caller>()
export const callerOf = (req: Request): Caller | null => callers.get(req) ?? null

/**
 * Does this session still owe its two-step code? True when the person turned two-step sign-in on (or COR requires
 * it: NEXT_PUBLIC_TWO_STEP=required) and this session was opened with the password alone.
 * Only call with a token the sign-in service has already verified: the level is read from the token itself.
 */
export function owesSecondStep(token: string, factors: { status: string }[] | undefined, required = process.env.NEXT_PUBLIC_TWO_STEP === 'required'): boolean {
  if (!required && !factors?.some(f => f.status === 'verified')) return false
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).aal !== 'aal2' }
  catch { return true }
}

function bearer(req: Request): string {
  return (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
}

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// ── Download tickets ─────────────────────────────────────────
// A plain link (window.open, <a href>) can't carry an Authorization header, so file downloads use a short-lived
// ticket instead: POST /api/download-ticket (with the session token) → `?ticket=…` on the download URL.
// The ticket names the user and the one API path it opens, and expires after 2 minutes, so it is useless if it
// ends up in a log. Signed with a key derived from the service-role key.
const TICKET_TTL_MS = 2 * 60 * 1000
function ticketKey(): string {
  return createHmac('sha256', serviceKey || 'no-key').update('cor-download-ticket-v1').digest('hex')
}
function ticketSig(payload: string): string {
  return createHmac('sha256', ticketKey()).update(payload).digest('base64url')
}
export function signDownloadTicket(caller: Caller, path: string): string {
  const payload = Buffer.from(JSON.stringify({ id: caller.id, e: caller.email, p: path, x: Date.now() + TICKET_TTL_MS })).toString('base64url')
  return `${payload}.${ticketSig(payload)}`
}
function callerFromTicket(req: Request): Caller | null {
  if (!serviceKey) return null
  let url: URL
  try { url = new URL(req.url) } catch { return null }
  const ticket = url.searchParams.get('ticket')
  if (!ticket || req.method !== 'GET') return null
  const [payload, sig] = ticket.split('.')
  if (!payload || !sig || !sameSecret(sig, ticketSig(payload))) return null
  try {
    const t = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof t.x !== 'number' || t.x < Date.now() || t.p !== url.pathname || !t.e) return null
    const email = String(t.e).toLowerCase()
    return { id: t.id || null, email, isPlatformOwner: email === SUPER_OWNER, viaServiceKey: false }
  } catch { return null }
}

/** The verified caller, or null when there is no valid session token (or download ticket). */
export async function getCaller(req: Request): Promise<Caller | null> {
  const caller = await findCaller(req)
  if (caller) callers.set(req, caller)
  return caller
}

async function findCaller(req: Request): Promise<Caller | null> {
  const token = bearer(req)
  if (!token) return callerFromTicket(req)
  if (serviceKey && sameSecret(token, serviceKey)) {
    return { id: null, email: SUPER_OWNER, isPlatformOwner: true, viaServiceKey: true }
  }
  try {
    const { data, error } = await serverDb.auth.getUser(token)
    if (error || !data?.user?.email) return null
    if (owesSecondStep(token, data.user.factors)) return null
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

/**
 * Can the caller act inside this group? Returns their role, or a ready-to-send error response.
 * Use in routes: `const r = await roleIn(req, groupId); if (r instanceof NextResponse) return r`.
 */
export async function roleIn(caller: Caller, groupId: string | null | undefined): Promise<GroupRole | NextResponse> {
  const role = await getGroupRole(caller, groupId)
  if (!role) return forbidden('Not a member of this group')
  return role
}
