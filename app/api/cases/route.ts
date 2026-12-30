import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import { audited } from '../../lib/accessLog'


// GET /api/cases?userId=xxx — list all cases for a user
// GET /api/cases?userId=xxx&id=yyy — get a single case
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  if (id) {
    const { data, error } = await supabase
      .from('cases')
      .select('*')
      .eq('user_id', userId)
      .eq('id', id)
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ case: data })
  }

  const { data, error } = await supabase
    .from('cases')
    .select('*')
    .eq('user_id', userId)
    .order('case_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ cases: data || [] })
}

// POST /api/cases — create a new case
async function handlePOST(req: NextRequest) {
  const body = await req.json()
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { userId: _u, userEmail: _e, user_id: _uid, user_email: _ue, id: _id, groupId, ...rest } = body
  if (groupId && !(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')
  const userEmail = caller.email

  const payload: Record<string, unknown> = {
    user_id: userId,
    user_email: userEmail || null,
    group_id: groupId || null,
    ...rest,
  }

  const { data, error } = await supabase
    .from('cases')
    .insert(payload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ case: data })
}

// PATCH /api/cases — update a case
async function handlePATCH(req: NextRequest) {
  const body = await req.json()
  // Strip client-only fields that aren't columns on `cases` so Supabase
  // doesn't reject with "column not found" (userEmail / groupId are only
  // used on create; the DB columns are user_email / group_id).
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  // user_id / group_id can't be changed here.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, userId: _u, userEmail: _userEmail, groupId: _groupId, user_id: _uid, group_id: _gid, ...updates } = body

  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })

  const { data, error } = await supabase
    .from('cases')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ case: data })
}

// DELETE /api/cases?id=xxx&userId=yyy
async function handleDELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })

  const { error } = await supabase
    .from('cases')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('cases', handleGET)
export const POST = audited('cases', handlePOST)
export const PATCH = audited('cases', handlePATCH)
export const DELETE = audited('cases', handleDELETE)
