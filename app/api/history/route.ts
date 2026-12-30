import { NextRequest, NextResponse } from 'next/server'
import { getCaller, serverDb as supabase, unauthorized } from '../../lib/auth'
import { audited } from '../../lib/accessLog'


async function handleGET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  // Delete expired unpinned conversations
  await supabase
    .from('conversations')
    .delete()
    .eq('user_id', userId)
    .eq('pinned', false)
    .lt('expires_at', new Date().toISOString())

  const { data, error } = await supabase
    .from('conversations')
    .select('id, title, messages, pinned, created_at, expires_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ conversations: [] })
  return NextResponse.json({ conversations: data || [] })
}

async function handlePOST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { title, messages, id } = await req.json()

  if (!messages) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // If an id is passed, this is the same chat session — update it in place (one chat = one entry).
  if (id) {
    const { data, error } = await supabase
      .from('conversations')
      .update({ title: title || 'Conversation', messages })
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single()
    if (!error && data) return NextResponse.json({ conversation: data })
    // If the row vanished (e.g. expired/deleted), fall through and insert a fresh one.
  }

  const { data, error } = await supabase
    .from('conversations')
    .insert({
      user_id: userId,
      title: title || 'Conversation',
      messages: messages,
      pinned: false,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ conversation: data })
}

async function handlePATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id, pinned } = await req.json()

  const updateData: any = { pinned }
  if (pinned) {
    updateData.expires_at = null
  } else {
    updateData.expires_at = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
  }

  const { error } = await supabase
    .from('conversations')
    .update(updateData)
    .eq('id', id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

async function handleDELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id } = await req.json()

  const { error } = await supabase
    .from('conversations')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('chat-history', handleGET)
export const POST = audited('chat-history', handlePOST)
export const PATCH = audited('chat-history', handlePATCH)
export const DELETE = audited('chat-history', handleDELETE)
