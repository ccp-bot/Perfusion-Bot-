import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import OpenAI from 'openai'
import { TIMEOUTS } from '../../lib/timeouts'
import { audited } from '../../lib/accessLog'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY!, timeout: TIMEOUTS.embedding, maxRetries: 1 })

async function embed(text: string): Promise<number[] | null> {
  try {
    const res = await openai.embeddings.create({ model: 'text-embedding-3-small', input: text.slice(0, 8000) || ' ' })
    return res.data[0].embedding
  } catch { return null }
}

// GET /api/notes?userId=xxx — list a user's notes (title, folder, content)
async function handleGET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  const { data, error } = await supabase
    .from('documents')
    .select('id, content, source_file, folder, created_at')
    .eq('category', 'Notes')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const notes = (data || []).map(d => ({
    id: d.id,
    title: d.source_file || 'Untitled',
    folder: d.folder || null,
    content: d.content || '',
    createdAt: d.created_at,
  }))
  return NextResponse.json({ notes })
}

// POST /api/notes — create a text note { userId, title, body, folder }
async function handlePOST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { title, body, folder, groupId } = await req.json()
  if (groupId && !(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')
  if ((!title?.trim() && !body?.trim())) {
    return NextResponse.json({ error: 'A title or some text is required' }, { status: 400 })
  }
  const text = (body || '').toString()
  const embedding = await embed(`${title || ''}\n${text}`)

  const { data, error } = await supabase
    .from('documents')
    .insert({
      content: text,
      embedding,
      category: 'Notes',
      user_id: userId,
      // Tag the note to the hospital it was written in, so it stays scoped there for multi-hospital users.
      group_id: groupId || null,
      source_file: (title || 'Untitled').toString().slice(0, 200),
      folder: folder ? folder.toString() : null,
      institution_id: groupId || 'hospital_a',
      created_at: new Date().toISOString(),
    })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, id: data.id })
}

// PATCH /api/notes — update { id, userId, title?, body?, folder? }
async function handlePATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id, title, body, folder } = await req.json()
  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })

  const update: Record<string, any> = {}
  if (title !== undefined) update.source_file = (title || 'Untitled').toString().slice(0, 200)
  if (folder !== undefined) update.folder = folder ? folder.toString() : null
  if (body !== undefined) {
    update.content = body.toString()
    update.embedding = await embed(`${title || ''}\n${body}`)
  }

  const { error } = await supabase.from('documents').update(update).eq('id', id).eq('user_id', userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// DELETE /api/notes — { id, userId }
async function handleDELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })
  const { error } = await supabase.from('documents').delete().eq('id', id).eq('user_id', userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('notes', handleGET)
export const POST = audited('notes', handlePOST)
export const PATCH = audited('notes', handlePATCH)
export const DELETE = audited('notes', handleDELETE)
