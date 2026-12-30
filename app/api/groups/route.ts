import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, serverDb as supabase, unauthorized } from '../../lib/auth'
import { audited } from '../../lib/accessLog'

// Who is calling comes from the verified session token (app/lib/auth.ts). The userId / email / userEmail
// fields the app still sends are ignored.

// GET /api/groups — the caller's groups, role, and members
async function handleGET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()

  // Platform owner sees ALL groups without being a member
  if (caller.isPlatformOwner) {
    const { data: allGroups } = await supabase
      .from('groups')
      .select('id, name, owner_id, created_at')
      .order('created_at', { ascending: true })

    const result = (allGroups || []).map(g => ({
      group_id: g.id,
      role: 'owner',
      email: caller.email,
      group: g,
    }))

    return NextResponse.json({ memberships: result })
  }

  const userId = caller.id!
  const email = caller.email

  // Regular users — check memberships
  const { data: byId } = await supabase
    .from('group_members')
    .select('id, group_id, role, email')
    .eq('user_id', userId)

  let memberships = byId || []

  // Claim any pending invites for the caller's verified email (case-insensitive)
  const { data: pending } = await supabase
    .from('group_members')
    .select('id, group_id, role, email')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    .is('user_id', null)

  if (pending && pending.length > 0) {
    for (const invite of pending) {
      await supabase
        .from('group_members')
        .update({ user_id: userId })
        .eq('id', invite.id)
    }
    memberships = [...memberships, ...pending]
  }

  const groupIds = memberships.map(m => m.group_id)
  let groups: any[] = []
  if (groupIds.length > 0) {
    const { data } = await supabase
      .from('groups')
      .select('id, name, owner_id, created_at')
      .in('id', groupIds)
    groups = data || []
  }

  const result = memberships.map(m => ({
    ...m,
    group: groups.find(g => g.id === m.group_id) || null
  }))

  return NextResponse.json({ memberships: result })
}

// POST /api/groups — create a new group (platform owner only)
async function handlePOST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  if (!caller.isPlatformOwner) {
    return NextResponse.json({ error: 'Only the platform owner can create groups' }, { status: 403 })
  }

  const { name } = await req.json()
  if (!name) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // The platform owner is not added as a member — they manage from above
  const { data: group, error: groupError } = await supabase
    .from('groups')
    .insert({ name, owner_id: caller.id })
    .select()
    .single()

  if (groupError) return NextResponse.json({ error: groupError.message }, { status: 500 })
  return NextResponse.json({ group })
}

// PATCH /api/groups — invite member, change role, or rename group
async function handlePATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()

  const { action, groupId, targetEmail, newRole, newName } = await req.json()
  if (!groupId) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  const requesterRole = await getGroupRole(caller, groupId)
  if (!requesterRole) return NextResponse.json({ error: 'Not a member of this group' }, { status: 403 })

  if (action === 'rename') {
    if (requesterRole !== 'owner') return NextResponse.json({ error: 'Only owners can rename groups' }, { status: 403 })
    const { error } = await supabase.from('groups').update({ name: newName }).eq('id', groupId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (action === 'invite') {
    if (requesterRole === 'worker') return NextResponse.json({ error: 'Workers cannot invite members' }, { status: 403 })
    if (!targetEmail) return NextResponse.json({ error: 'Email required' }, { status: 400 })

    // Check if already a member by email
    const { data: existing } = await supabase
      .from('group_members')
      .select('id')
      .eq('group_id', groupId)
      .eq('email', targetEmail)
      .maybeSingle()

    if (existing) return NextResponse.json({ error: 'User is already a member of this group' }, { status: 400 })

    const role = newRole || 'worker'
    if (role !== 'worker' && role !== 'admin') return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    if (role === 'admin' && requesterRole !== 'owner') {
      return NextResponse.json({ error: 'Only owners can add admins' }, { status: 403 })
    }

    // Insert with email, user_id will be claimed when they log in
    const { error } = await supabase
      .from('group_members')
      .insert({ group_id: groupId, email: targetEmail, role, user_id: null })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (action === 'change_role') {
    if (requesterRole !== 'owner') return NextResponse.json({ error: 'Only owners can change roles' }, { status: 403 })
    if (!targetEmail || !newRole) return NextResponse.json({ error: 'Email and role required' }, { status: 400 })
    if (newRole !== 'worker' && newRole !== 'admin') return NextResponse.json({ error: 'Cannot assign that role' }, { status: 403 })

    const { data: target } = await supabase
      .from('group_members')
      .select('role')
      .eq('group_id', groupId)
      .eq('email', targetEmail)
      .maybeSingle()
    if (!target) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
    if (target.role === 'owner') return NextResponse.json({ error: "Cannot change the group owner's role" }, { status: 403 })

    const { error } = await supabase
      .from('group_members')
      .update({ role: newRole })
      .eq('group_id', groupId)
      .eq('email', targetEmail)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

// DELETE /api/groups — remove a member
async function handleDELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()

  const { groupId, targetEmail } = await req.json()
  if (!groupId || !targetEmail) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  const requesterRole = await getGroupRole(caller, groupId)
  if (!requesterRole || requesterRole === 'worker') {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  // Check target's role
  const { data: target } = await supabase
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('email', targetEmail)
    .maybeSingle()

  if (!target) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
  if (target.role === 'owner') return NextResponse.json({ error: 'Cannot remove the group owner' }, { status: 403 })
  if (requesterRole === 'admin' && target.role === 'admin') {
    return NextResponse.json({ error: 'Admins cannot remove other admins' }, { status: 403 })
  }

  const { error } = await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('email', targetEmail)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('team-members', handleGET)
export const POST = audited('team-members', handlePOST)
export const PATCH = audited('team-members', handlePATCH)
export const DELETE = audited('team-members', handleDELETE)
