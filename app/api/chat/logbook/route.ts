import { NextRequest, NextResponse } from 'next/server'
import { getCaller, serverDb as supabase, unauthorized } from '../../../lib/auth'
import { audited } from '../../../lib/accessLog'


async function handleGET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  const { data, error } = await supabase
    .from('documents')
    .select('id, content, category, created_at')
    .eq('user_id', userId)
    .eq('category', 'Logbook')
    .order('created_at', { ascending: false })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ entries: data })
}

async function handleDELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id } = await req.json()

  // Your own entries only.
  const { error } = await supabase
    .from('documents')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('logbook', handleGET)
export const DELETE = audited('logbook', handleDELETE)
