import { NextRequest, NextResponse } from 'next/server'
import {
  getTodayList, markTasksDone, updateEquipment, undoLastCompletion, resolveName, zonedToUtc,
  TaskSetupError, type EquipmentChange,
} from '../../lib/dailyTasks'

// Daily Task Assistant — the same three bot actions COR uses in chat, as plain API calls
// (for a future Tasks panel, or testing).
//
// GET  /api/daily-tasks?groupId=xxx
//      → today's list: { today, text, daily, dueToday, overdue, expiring }
// POST /api/daily-tasks  { action: 'complete',  groupId, taskCodes: ['D-03'], userId, userEmail, doneBy?, completedAtLocal? }
// POST /api/daily-tasks  { action: 'equipment', groupId, changes: [{ id?, location, item, tag?, expiration_date? }], userId, userEmail }
// POST /api/daily-tasks  { action: 'undo',      groupId, userEmail, taskCode? }

function fail(e: any) {
  if (e instanceof TaskSetupError) return NextResponse.json({ error: e.message }, { status: 503 })
  return NextResponse.json({ error: e?.message || 'Something went wrong' }, { status: 500 })
}

export async function GET(req: NextRequest) {
  const groupId = new URL(req.url).searchParams.get('groupId')
  if (!groupId) return NextResponse.json({ error: 'Missing groupId' }, { status: 400 })
  try {
    const { list, text } = await getTodayList(groupId)
    const slim = (entries: typeof list.daily) => entries.map(e => ({
      code: e.task.task_code, name: e.task.name, frequency: e.task.frequency, dueRule: e.task.due_rule,
      status: e.status.kind,
      daysOverdue: e.status.kind === 'overdue' ? e.status.days : 0,
      lastDone: e.last ? { on: e.last.completed_on, at: e.last.completed_at, by: e.last.done_by_name } : null,
    }))
    return NextResponse.json({
      today: list.today,
      text,
      daily: slim(list.daily),
      dueToday: slim(list.dueToday),
      overdue: slim(list.overdue),
      expiring: list.expiring.map(x => ({ ...x.eq, daysLeft: x.daysLeft })),
    })
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { action, groupId, userId, userEmail } = body
  if (!groupId) return NextResponse.json({ error: 'Missing groupId' }, { status: 400 })
  try {
    const me = await resolveName(userId, userEmail)

    if (action === 'complete') {
      const codes: string[] = Array.isArray(body.taskCodes) ? body.taskCodes : body.taskCode ? [body.taskCode] : []
      if (!codes.length) return NextResponse.json({ error: 'Missing taskCodes' }, { status: 400 })
      const completedAt = body.completedAtLocal ? zonedToUtc(String(body.completedAtLocal)) || undefined : undefined
      const doneBy = body.doneBy ? String(body.doneBy) : me
      const message = await markTasksDone({
        groupId, taskCodes: codes, doneByName: doneBy, doneByUserId: doneBy === me ? userId : null,
        loggedByEmail: userEmail, completedAt, note: body.note || null,
      })
      return NextResponse.json({ success: true, message })
    }

    if (action === 'equipment') {
      const changes: EquipmentChange[] = Array.isArray(body.changes) ? body.changes : []
      if (!changes.length) return NextResponse.json({ error: 'Missing changes' }, { status: 400 })
      const message = await updateEquipment(groupId, changes, me)
      return NextResponse.json({ success: true, message })
    }

    if (action === 'undo') {
      const message = await undoLastCompletion(groupId, userEmail, body.taskCode || null)
      return NextResponse.json({ success: true, message })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) { return fail(e) }
}
