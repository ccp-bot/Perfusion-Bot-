import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized, forbidden, type Caller } from '../../lib/auth'


// Answer-format templates are stored in `documents` with a distinct category and NO embedding
// (so they never appear in RAG retrieval). source_file = the topic, content = the format.
const CAT = 'ResponseTemplate'

// A company template: owner/admin of its group. A personal one: its author.
async function canEdit(caller: Caller, id: string): Promise<NextResponse | null> {
  const { data: t } = await supabase.from('documents').select('user_id, group_id').eq('id', id).eq('category', CAT).maybeSingle()
  if (!t) return NextResponse.json({ error: 'Template not found' }, { status: 404 })
  const ok = t.group_id ? isManager(await getGroupRole(caller, t.group_id)) : t.user_id === caller.id
  return ok ? null : forbidden('Not allowed to change this template')
}

// GET /api/answer-templates?groupId=&userId= — list this group's (or user's) templates
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const groupId = searchParams.get('groupId')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  if (groupId && !(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')
  let q = supabase.from('documents').select('id, source_file, content, created_at').eq('category', CAT).order('created_at', { ascending: false })
  if (groupId) q = q.eq('group_id', groupId)
  else if (userId) q = q.eq('user_id', userId)
  else return NextResponse.json({ templates: [] })
  const { data, error } = await q
  if (error) return NextResponse.json({ templates: [] })
  const templates = (data || []).map(d => ({ id: d.id, topic: d.source_file || '', format: d.content || '' }))
  return NextResponse.json({ templates })
}

// POST /api/answer-templates — create { topic, format, groupId, userId, userEmail, userRole }
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const userEmail = caller.email
  const { topic, format, groupId } = await req.json()
  if (!topic?.trim() || !format?.trim()) return NextResponse.json({ error: 'A topic and a format are required' }, { status: 400 })
  if (groupId && !isManager(await getGroupRole(caller, groupId))) {
    return NextResponse.json({ error: 'Only owners and admins can create company templates' }, { status: 403 })
  }
  const { data, error } = await supabase.from('documents').insert({
    content: format.trim(), embedding: null, category: CAT,
    source_file: topic.trim().slice(0, 200),
    group_id: groupId || null, institution_id: groupId || 'hospital_a',
    user_id: userId || null, uploaded_by: userEmail || null, created_at: new Date().toISOString(),
  }).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, id: data.id })
}

// PATCH /api/answer-templates — { id, topic?, format? }
export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const { id, topic, format } = await req.json()
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const denied = await canEdit(caller, id)
  if (denied) return denied
  const update: Record<string, any> = {}
  if (topic !== undefined) update.source_file = String(topic).trim().slice(0, 200)
  if (format !== undefined) update.content = String(format).trim()
  const { error } = await supabase.from('documents').update(update).eq('id', id).eq('category', CAT)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// DELETE /api/answer-templates — { id }
export async function DELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const denied = await canEdit(caller, id)
  if (denied) return denied
  const { error } = await supabase.from('documents').delete().eq('id', id).eq('category', CAT)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
