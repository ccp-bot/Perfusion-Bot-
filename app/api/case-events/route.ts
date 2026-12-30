import { NextRequest, NextResponse } from 'next/server'
import { getCaller, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import { audited } from '../../lib/accessLog'


// GET /api/case-events?caseId=xxx&userId=yyy
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const caseId = searchParams.get('caseId')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  if (!caseId) {
    return NextResponse.json({ error: 'Missing caseId' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('case_events')
    .select('*')
    .eq('case_id', caseId)
    .eq('user_id', userId)
    .order('event_time', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ events: data || [] })
}

// POST /api/case-events — create event
async function handlePOST(req: NextRequest) {
  const body = await req.json()
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { caseId, eventType, label, details, eventTime } = body

  if (!caseId || !eventType) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  // The case must be the caller's own.
  const { data: own } = await supabase.from('cases').select('id').eq('id', caseId).eq('user_id', userId).maybeSingle()
  if (!own) return forbidden('Not your case')

  const payload = {
    case_id: caseId,
    user_id: userId,
    event_type: eventType,
    label: label || null,
    details: details || null,
    event_time: eventTime || new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from('case_events')
    .insert(payload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ event: data })
}

// PATCH /api/case-events — update an event (e.g. add/change its note)
async function handlePATCH(req: NextRequest) {
  const body = await req.json()
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id, note, details, label, eventTime } = body

  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })

  // Fetch current event so we can merge details
  const { data: current, error: fetchErr } = await supabase
    .from('case_events')
    .select('details')
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 })

  const merged: Record<string, unknown> = { ...(current?.details || {}) }
  if (details && typeof details === 'object') Object.assign(merged, details)
  if (typeof note === 'string') merged.note = note

  const patch: Record<string, unknown> = { details: merged }
  if (typeof label === 'string') patch.label = label
  if (typeof eventTime === 'string') patch.event_time = eventTime

  const { data, error } = await supabase
    .from('case_events')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ event: data })
}

// DELETE /api/case-events?id=xxx&userId=yyy
async function handleDELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })

  const { error } = await supabase
    .from('case_events')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('case-events', handleGET)
export const POST = audited('case-events', handlePOST)
export const PATCH = audited('case-events', handlePATCH)
export const DELETE = audited('case-events', handleDELETE)
