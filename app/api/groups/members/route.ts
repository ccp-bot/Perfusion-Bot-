import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, serverDb as supabase, unauthorized } from '../../../lib/auth'
import { audited } from '../../../lib/accessLog'

// GET /api/groups/members?groupId=xxx — get all members of a group (members of that group only)
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const groupId = searchParams.get('groupId')

  if (!groupId) return NextResponse.json({ error: 'No group ID' }, { status: 400 })

  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  if (!(await getGroupRole(caller, groupId))) return NextResponse.json({ error: 'Not a member of this group' }, { status: 403 })

  const { data: members, error } = await supabase
    .from('group_members')
    .select('id, user_id, role, email, created_at')
    .eq('group_id', groupId)
    .order('role', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ members: members || [] })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('team-members', handleGET)
