import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'


// GET /api/inventory?groupId=xxx — list all inventory items
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const groupId = searchParams.get('groupId')

  if (!groupId) return NextResponse.json({ items: [] })
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  if (!(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  const { data, error } = await supabase
    .from('inventory')
    .select('*')
    .eq('group_id', groupId)
    .order('item_name', { ascending: true })

  if (error) return NextResponse.json({ items: [] })
  return NextResponse.json({ items: data || [] })
}

// POST /api/inventory — add or update an inventory item
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const userId = caller.id
  const { groupId, itemName, quantity, imageUrl } = await req.json()

  if (!groupId || !itemName) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  if (!(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  // Check if item already exists
  const { data: existing } = await supabase
    .from('inventory')
    .select('id, quantity')
    .eq('group_id', groupId)
    .ilike('item_name', itemName)
    .single()

  if (existing) {
    // Update quantity (add to existing)
    const newQty = (existing.quantity || 0) + (quantity || 0)
    const { error } = await supabase
      .from('inventory')
      .update({ quantity: newQty, updated_by: userId, image_url: imageUrl || undefined })
      .eq('id', existing.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, action: 'updated', newQuantity: newQty })
  } else {
    const { error } = await supabase
      .from('inventory')
      .insert({
        group_id: groupId,
        item_name: itemName,
        quantity: quantity || 0,
        image_url: imageUrl || null,
        added_by: userId,
        updated_by: userId,
      })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, action: 'added' })
  }
}

// PATCH /api/inventory — set quantity directly
export async function PATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const userId = caller.id
  const { id, quantity } = await req.json()

  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const { data: item } = await supabase.from('inventory').select('group_id').eq('id', id).maybeSingle()
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })
  if (!(await getGroupRole(caller, item.group_id))) return forbidden('Not a member of this group')

  const { error } = await supabase
    .from('inventory')
    .update({ quantity, updated_by: userId })
    .eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// DELETE /api/inventory — remove an item
export async function DELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const { id } = await req.json()

  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const { data: item } = await supabase.from('inventory').select('group_id').eq('id', id).maybeSingle()
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })
  if (!isManager(await getGroupRole(caller, item.group_id))) {
    return NextResponse.json({ error: 'Only owners and admins can delete items' }, { status: 403 })
  }

  const { error } = await supabase.from('inventory').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
