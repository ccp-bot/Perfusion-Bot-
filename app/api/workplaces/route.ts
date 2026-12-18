import { NextRequest, NextResponse } from 'next/server'
import { getCaller, serverDb as supabase, unauthorized } from '../../lib/auth'


// GET /api/workplaces?userId=... — list a user's saved workplaces (synced to their account)
export async function GET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { data, error } = await supabase
    .from('workplaces')
    .select('id, data, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) return NextResponse.json({ workplaces: [] })
  const workplaces = (data || []).map(r => ({ id: r.id, ...(r.data || {}) }))
  return NextResponse.json({ workplaces })
}

// POST /api/workplaces — create or update { userId, id?, data }
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id, data } = await req.json()
  if (!data) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  if (id) {
    const { error } = await supabase.from('workplaces').update({ data }).eq('id', id).eq('user_id', userId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, id })
  }
  const { data: row, error } = await supabase.from('workplaces').insert({ user_id: userId, data }).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, id: row.id })
}

// DELETE /api/workplaces — { id, userId }
export async function DELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  const { error } = await supabase.from('workplaces').delete().eq('id', id).eq('user_id', userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
