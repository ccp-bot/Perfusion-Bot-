import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import { notifyGroup } from '../../lib/notify'

// The caller comes from the verified session token (app/lib/auth.ts); a userId in the request is ignored.

// GET /api/notifications — the caller's notifications
export async function GET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return NextResponse.json({ notifications: [] }, { status: 401 })

  const { data, error } = await supabase
    .from('notifications')
    .select('id, group_id, category, message, created_by_email, read, created_at')
    .eq('user_id', caller.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) return NextResponse.json({ notifications: [] })
  return NextResponse.json({ notifications: data || [] })
}

// PATCH /api/notifications — mark the caller's notifications as read { category? }
export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const { category } = await req.json()

  let query = supabase
    .from('notifications')
    .update({ read: true })
    .eq('user_id', caller.id)
    .eq('read', false)

  if (category) {
    query = query.eq('category', category)
  }

  const { error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// POST /api/notifications — notify a group's members { groupId, category, message }. Owners/admins of that group.
// (Server routes call notifyGroup() in app/lib/notify.ts directly.)
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const { groupId, category, message } = await req.json()
  if (!groupId || !category) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  if (!isManager(await getGroupRole(caller, groupId))) return forbidden('Only owners and admins can notify the group')

  const { error } = await notifyGroup({ groupId, category, message, createdByEmail: caller.email, createdByUserId: caller.id })
  if (error) return NextResponse.json({ error }, { status: 500 })
  return NextResponse.json({ success: true })
}
