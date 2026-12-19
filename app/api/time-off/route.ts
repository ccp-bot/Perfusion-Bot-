import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import { isValidTimeOffDate } from '../../lib/timeOffIntent'


// GET /api/time-off?groupId=xxx&userId=yyy — get time-off requests
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const groupId = searchParams.get('groupId')
  const userId = searchParams.get('userId')
  const pendingOnly = searchParams.get('pending')

  if (!groupId) return NextResponse.json({ requests: [] })
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  if (!(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  let query = supabase
    .from('time_off_requests')
    .select('*')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })

  if (userId) query = query.eq('user_id', userId)
  if (pendingOnly === 'true') query = query.eq('status', 'pending')

  const { data } = await query
  return NextResponse.json({ requests: data || [] })
}

// POST /api/time-off — create a time-off request
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const userEmail = caller.email
  const { groupId, date, reason } = await req.json()

  if (!groupId || !date) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  // Only real dates from today up to a year ahead (stops odd parses like a "2037" request).
  if (!isValidTimeOffDate(date)) return NextResponse.json({ error: 'Date must be YYYY-MM-DD, today to one year ahead' }, { status: 400 })
  if (!(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  const { error } = await supabase.from('time_off_requests').insert({
    group_id: groupId,
    user_id: userId,
    user_email: userEmail,
    date,
    reason: reason || '',
    status: 'pending',
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// PATCH /api/time-off — approve or deny a request (Admin/Owner only)
export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const { id, status } = await req.json()

  if (!id || !status) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  // Owner/admin of the group the request belongs to.
  const { data: reqRow } = await supabase.from('time_off_requests').select('group_id').eq('id', id).maybeSingle()
  if (!reqRow) return NextResponse.json({ error: 'Request not found' }, { status: 404 })
  if (!isManager(await getGroupRole(caller, reqRow.group_id))) {
    return NextResponse.json({ error: 'Only owners and admins can manage requests' }, { status: 403 })
  }
  if (status !== 'approved' && status !== 'denied') {
    return NextResponse.json({ error: 'Status must be approved or denied' }, { status: 400 })
  }

  const { error } = await supabase
    .from('time_off_requests')
    .update({ status, reviewed_at: new Date().toISOString() })
    .eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
