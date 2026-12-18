import { NextRequest, NextResponse } from 'next/server'
import { localDate, TaskSetupError } from '../../../lib/dailyTasks'
import { loadExportInput, buildChecklistWorkbook, exportFileName } from '../../../lib/checklistExport'
import { getCaller, getGroupRole, unauthorized } from '../../../lib/auth'

// GET /api/daily-tasks/export?groupId=xxx&month=YYYY-MM
// → the department checklist workbook for that month (default: this month), built from COR's live data.
// Tabs: Daily log, Expiration dates, Equipment, Pump cleaning, Completion log.
export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const groupId = sp.get('groupId')
  if (!groupId) return NextResponse.json({ error: 'Missing groupId' }, { status: 400 })
  // Members of the group only (verified session token — app/lib/auth.ts).
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  if (!(await getGroupRole(caller, groupId))) return NextResponse.json({ error: 'Not a member of this group' }, { status: 403 })
  const month = sp.get('month') && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.get('month')!) ? sp.get('month')! : localDate(new Date()).slice(0, 7)
  try {
    const input = await loadExportInput(groupId, month)
    const buf = await buildChecklistWorkbook(input)
    const name = exportFileName(input.groupName, month)
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e: any) {
    if (e instanceof TaskSetupError) return NextResponse.json({ error: e.message }, { status: 503 })
    console.error('[checklist export]', e)
    return NextResponse.json({ error: e?.message || 'Could not build the spreadsheet' }, { status: 500 })
  }
}
