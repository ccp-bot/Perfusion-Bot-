import { NextRequest, NextResponse } from 'next/server'
import {
  getChecklist, getCardData, markTasksDone, uncheckTask, updateEquipment, removeEquipment, undoLastCompletion, resolveName, zonedToUtc,
  checkItem, uncheckItem,
  canManageEquipment, ADD_REMOVE_DENIED, TaskSetupError, type EquipmentChange,
} from '../../lib/dailyTasks'
import { getCaller, getGroupRole, unauthorized } from '../../lib/auth'

// Daily Task Assistant — the same bot actions COR uses in chat, as plain API calls.
// The tap-to-check card in chat (app/components/TaskChecklist.tsx) uses GET + complete/uncheck.
//
// GET  /api/daily-tasks?groupId=xxx&userEmail=yyy
//      → { card, text } — card = data for the checklist card, text = the same list as plain text
// POST /api/daily-tasks  { action: 'complete',  groupId, taskCodes: ['D-03'], userId, userEmail, doneBy?, completedAtLocal? }
// POST /api/daily-tasks  { action: 'uncheck',   groupId, taskCode: 'D-03', userEmail }   (only your own check from today)
// POST /api/daily-tasks  { action: 'equipment', groupId, changes: [{ id?, category?, location, item, tag?, expiration_date? }], userId, userEmail }
// POST /api/daily-tasks  { action: 'removeEquipment', groupId, id, userId, userEmail }
// POST /api/daily-tasks  { action: 'checkItem' | 'uncheckItem', groupId, equipmentId, userId, userEmail }
//      → one item's check for today; the task completes itself when every item in its list is checked
// Adding (a change with no id) and removing equipment: owners/admins only, checked here against group_members.
// POST /api/daily-tasks  { action: 'undo',      groupId, userEmail, taskCode? }
// complete / uncheck / equipment / removeEquipment also return the refreshed { card }.

// Who is acting comes from the verified session token (app/lib/auth.ts); the userId / userEmail the card sends
// are ignored. The caller must belong to the group (or be the platform owner).
async function member(req: NextRequest, groupId: string) {
  const caller = await getCaller(req)
  if (!caller) return { error: unauthorized() }
  if (!(await getGroupRole(caller, groupId))) return { error: NextResponse.json({ error: 'Not a member of this group' }, { status: 403 }) }
  return { userId: caller.id, userEmail: caller.email }
}

function fail(e: any) {
  if (e instanceof TaskSetupError) return NextResponse.json({ error: e.message }, { status: 503 })
  return NextResponse.json({ error: e?.message || 'Something went wrong' }, { status: 500 })
}

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const groupId = sp.get('groupId')
  if (!groupId) return NextResponse.json({ error: 'Missing groupId' }, { status: 400 })
  const m = await member(req, groupId)
  if ('error' in m) return m.error
  try {
    const { card, text } = await getChecklist(groupId, { userId: m.userId, email: m.userEmail })
    return NextResponse.json({ card, text })
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { action, groupId } = body
  if (!groupId) return NextResponse.json({ error: 'Missing groupId' }, { status: 400 })
  const m = await member(req, groupId)
  if ('error' in m) return m.error
  const { userId, userEmail } = m
  const who = { userId, email: userEmail }
  try {
    if (action === 'complete') {
      const codes: string[] = Array.isArray(body.taskCodes) ? body.taskCodes : body.taskCode ? [body.taskCode] : []
      if (!codes.length) return NextResponse.json({ error: 'Missing taskCodes' }, { status: 400 })
      const me = await resolveName(userId, userEmail)
      const completedAt = body.completedAtLocal ? zonedToUtc(String(body.completedAtLocal)) || undefined : undefined
      const doneBy = body.doneBy ? String(body.doneBy) : me
      const message = await markTasksDone({
        groupId, taskCodes: codes, doneByName: doneBy, doneByUserId: doneBy === me ? userId : null,
        loggedByEmail: userEmail, completedAt, note: body.note || null,
      })
      return NextResponse.json({ success: true, message, card: await getCardData(groupId, who) })
    }

    if (action === 'uncheck') {
      if (!body.taskCode) return NextResponse.json({ error: 'Missing taskCode' }, { status: 400 })
      const message = await uncheckTask(groupId, String(body.taskCode), userEmail)
      const ok = message.startsWith('Unchecked')
      return NextResponse.json({ success: ok, message, card: await getCardData(groupId, who) }, { status: ok ? 200 : 409 })
    }

    if (action === 'equipment') {
      const changes: EquipmentChange[] = Array.isArray(body.changes) ? body.changes : []
      if (!changes.length) return NextResponse.json({ error: 'Missing changes' }, { status: 400 })
      const canAdd = await canManageEquipment(groupId, who)
      const message = await updateEquipment(groupId, changes, await resolveName(userId, userEmail), canAdd)
      const denied = message.includes(ADD_REMOVE_DENIED)
      const ok = !denied && !/isn't a date|I need its location/.test(message)
      return NextResponse.json({ success: ok, message, card: await getCardData(groupId, who) }, { status: denied ? 403 : ok ? 200 : 422 })
    }

    if (action === 'removeEquipment') {
      if (!body.id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
      if (!(await canManageEquipment(groupId, who))) return NextResponse.json({ error: ADD_REMOVE_DENIED, message: ADD_REMOVE_DENIED }, { status: 403 })
      const message = await removeEquipment(groupId, String(body.id))
      return NextResponse.json({ success: true, message, card: await getCardData(groupId, who) })
    }

    if (action === 'checkItem' || action === 'uncheckItem') {
      if (!body.equipmentId) return NextResponse.json({ error: 'Missing equipmentId' }, { status: 400 })
      const r = action === 'checkItem'
        ? await checkItem(groupId, String(body.equipmentId), await resolveName(userId, userEmail), who)
        : await uncheckItem(groupId, String(body.equipmentId), who)
      return NextResponse.json({ success: r.ok, message: r.message, card: await getCardData(groupId, who) }, { status: r.ok ? 200 : 409 })
    }

    if (action === 'undo') {
      const message = await undoLastCompletion(groupId, userEmail, body.taskCode || null)
      return NextResponse.json({ success: true, message })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) { return fail(e) }
}
