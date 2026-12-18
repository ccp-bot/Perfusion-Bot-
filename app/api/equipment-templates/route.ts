import { NextRequest, NextResponse } from 'next/server'
import { getCaller, serverDb as supabase, unauthorized } from '../../lib/auth'


// GET /api/equipment-templates?userId=xxx
export async function GET(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id

  const { data, error } = await supabase
    .from('equipment_templates')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ templates: data || [] })
}

// POST /api/equipment-templates — create a template
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const userEmail = caller.email
  const { name, equipment } = await req.json()
  if (!name) return NextResponse.json({ error: 'Missing name' }, { status: 400 })

  const { data, error } = await supabase
    .from('equipment_templates')
    .insert({
      user_id: userId,
      user_email: userEmail || null,
      name,
      equipment: equipment || {},
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ template: data })
}

// DELETE /api/equipment-templates?id=xxx&userId=yyy
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  if (!id) return NextResponse.json({ error: 'Missing id or userId' }, { status: 400 })

  const { error } = await supabase
    .from('equipment_templates')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
