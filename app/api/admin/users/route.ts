import { NextRequest, NextResponse } from 'next/server'
import { supabaseFetch } from '../../../lib/timeouts'
import { createClient } from '@supabase/supabase-js'
import { getCaller, SUPER_OWNER } from '../../../lib/auth'
import { audited } from '../../../lib/accessLog'

// Uses the service-role key to list every auth user. Owner-only.
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: supabaseFetch() } }
)

// GET /api/admin/users — list all users with name, tier, and signup date
async function handleGET(req: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Not configured (missing service role key).' }, { status: 500 })
  }

  // Verify the caller is the super owner via their session token.
  if (!(await getCaller(req))?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  // Pull every auth user (paginated).
  const authUsers: any[] = []
  let page = 1
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    authUsers.push(...data.users)
    if (data.users.length < 1000) break
    page++
  }

  // Enrich with display names and hospital memberships.
  const { data: profiles } = await admin.from('profiles').select('user_id, email, display_name')
  const { data: members } = await admin.from('group_members').select('user_id, email, role, group_id')
  const { data: groups } = await admin.from('groups').select('id, name')

  const groupName = (id: string) => (groups || []).find(g => g.id === id)?.name || 'Unknown'

  const users = authUsers.map(u => {
    const emailLower = (u.email || '').toLowerCase()
    const profile = (profiles || []).find(p => p.user_id === u.id || (p.email && p.email.toLowerCase() === emailLower))
    const userGroups = (members || [])
      .filter(m => m.user_id === u.id || (m.email && m.email.toLowerCase() === emailLower))
      .map(m => ({ name: groupName(m.group_id), role: m.role, groupId: m.group_id }))
    return {
      id: u.id,
      email: u.email,
      name: profile?.display_name || null,
      createdAt: u.created_at,
      groups: userGroups,
    }
  }).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

  return NextResponse.json({ users })
}

// DELETE /api/admin/users — owner deletes another user's account + data
async function handleDELETE(req: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Not configured (missing service role key).' }, { status: 500 })
  }

  if (!(await getCaller(req))?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const { targetUserId, targetEmail } = await req.json()
  if (!targetUserId) return NextResponse.json({ error: 'Missing targetUserId' }, { status: 400 })
  if (targetEmail && targetEmail.toLowerCase() === SUPER_OWNER) {
    return NextResponse.json({ error: 'Cannot delete the owner account.' }, { status: 403 })
  }

  await admin.from('documents').delete().eq('user_id', targetUserId)
  await admin.from('conversations').delete().eq('user_id', targetUserId)
  await admin.from('group_members').delete().eq('user_id', targetUserId)
  if (targetEmail) await admin.from('group_members').delete().eq('email', targetEmail)
  await admin.from('profiles').delete().eq('user_id', targetUserId)

  const { error } = await admin.auth.admin.deleteUser(targetUserId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}

// POST /api/admin/users { action: 'resetTwoStep', targetUserId } — someone lost their phone: remove their
// authenticator so they can sign in with the password and set it up again. Owner-only.
async function handlePOST(req: NextRequest) {
  if (!(await getCaller(req))?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { action, targetUserId } = await req.json().catch(() => ({}))
  if (action !== 'resetTwoStep' || !targetUserId) return NextResponse.json({ error: 'Missing action or targetUserId' }, { status: 400 })
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: targetUserId })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  for (const f of data.factors) {
    const { error: gone } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: targetUserId })
    if (gone) return NextResponse.json({ error: gone.message }, { status: 500 })
  }
  return NextResponse.json({ success: true, removed: data.factors.length })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('users', handleGET)
export const DELETE = audited('users', handleDELETE)
export const POST = audited('users', handlePOST, 'change')
