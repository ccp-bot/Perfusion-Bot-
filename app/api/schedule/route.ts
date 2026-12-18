import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'


// GET /api/schedule?groupId=xxx&weekStart=yyyy-mm-dd — get schedule for a week
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const groupId = searchParams.get('groupId')
  const weekStart = searchParams.get('weekStart')
  const getShiftTypes = searchParams.get('shiftTypes')

  if (!groupId) return NextResponse.json({ error: 'Missing groupId' }, { status: 400 })
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  if (!(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  // Return shift types if requested
  if (getShiftTypes === 'true') {
    const { data } = await supabase
      .from('shift_types')
      .select('*')
      .eq('group_id', groupId)
      .order('sort_order', { ascending: true })

    const { data: groupData } = await supabase
      .from('groups')
      .select('schedule_rules, set_weeks')
      .eq('id', groupId)
      .single()

    return NextResponse.json({ shiftTypes: data || [], generalRules: groupData?.schedule_rules || '', setWeeks: groupData?.set_weeks || 6 })
  }

  if (!weekStart) return NextResponse.json({ error: 'Missing weekStart' }, { status: 400 })

  // Get schedule entries for the week (7 days from weekStart)
  const endDate = new Date(weekStart)
  endDate.setDate(endDate.getDate() + 7)

  const { data, error } = await supabase
    .from('schedules')
    .select('*')
    .eq('group_id', groupId)
    .gte('date', weekStart)
    .lt('date', endDate.toISOString().split('T')[0])

  if (error) return NextResponse.json({ entries: [] })
  return NextResponse.json({ entries: data || [] })
}

// POST /api/schedule — set a schedule entry (Admin/Owner only)
export async function POST(req: NextRequest) {
  // userId / userEmail here name the STAFF MEMBER being scheduled; the caller comes from the session token.
  const { groupId, userId, userEmail, date, shiftType, action, shiftTypeName, shiftTypeColor, sortOrder, setWeeks } = await req.json()

  if (!groupId) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const manager = isManager(await getGroupRole(caller, groupId))

  // Manage shift types
  if (action === 'add_shift_type') {
    if (!manager) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    const { error } = await supabase.from('shift_types').insert({
      group_id: groupId,
      name: shiftTypeName,
      color: shiftTypeColor || '#4a5568',
      sort_order: sortOrder || 0,
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (action === 'delete_shift_type') {
    if (!manager) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    const { error } = await supabase.from('shift_types').delete().eq('id', shiftTypeName).eq('group_id', groupId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (action === 'save_shift_configs') {
    if (!manager) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    // shiftTypeName is reused to pass configs object: { [shiftName]: { eligible, perDay, rules } }
    // shiftTypeColor is reused to pass generalRules string
    const configs = shiftTypeName as any
    const generalRules = shiftTypeColor as string

    // Update each shift type with its config
    for (const [name, config] of Object.entries(configs as {[k: string]: any})) {
      await supabase
        .from('shift_types')
        .update({ eligible: config.eligible, per_day: config.perDay, rules: config.rules })
        .eq('group_id', groupId)
        .eq('name', name)
    }

    // Save general rules and set_weeks on the group
    const groupUpdate: any = { schedule_rules: generalRules }
    if (setWeeks !== undefined) groupUpdate.set_weeks = setWeeks
    await supabase.from('groups').update(groupUpdate).eq('id', groupId)

    return NextResponse.json({ success: true })
  }

  // Set schedule entry
  if (!manager) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  if ((!userId && !userEmail) || !date) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // Upsert — match by email (user_id may be NULL)
  const query = supabase
    .from('schedules')
    .select('id')
    .eq('group_id', groupId)
    .eq('date', date)

  if (userEmail) query.eq('user_email', userEmail)
  else query.eq('user_id', userId)

  const { data: existing } = await query.single()

  if (existing) {
    if (!shiftType) {
      // Remove entry
      await supabase.from('schedules').delete().eq('id', existing.id)
    } else {
      await supabase.from('schedules').update({ shift_type: shiftType }).eq('id', existing.id)
    }
  } else if (shiftType) {
    await supabase.from('schedules').insert({
      group_id: groupId,
      user_id: userId,
      user_email: userEmail,
      date,
      shift_type: shiftType,
    })
  }

  return NextResponse.json({ success: true })
}
