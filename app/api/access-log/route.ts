import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb, unauthorized, forbidden } from '../../lib/auth'
import { audited } from '../../lib/accessLog'

const PAGE = 100

// GET /api/access-log?groupId=…&email=…&before=<id> — newest first, 100 at a time.
// Owners and admins see their own hospital's rows. Without a groupId: every row, platform owner only.
async function list(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const q = new URL(req.url).searchParams
  const groupId = q.get('groupId'), email = (q.get('email') || '').trim().toLowerCase(), before = q.get('before')
  if (groupId ? !isManager(await getGroupRole(caller, groupId)) : !caller.isPlatformOwner) return forbidden()

  let query = serverDb.from('access_log').select('id, at, email, action, area, record_ids, status').order('id', { ascending: false }).limit(PAGE)
  if (groupId) query = query.eq('group_id', groupId)
  if (email) query = query.eq('email', email)
  if (before && /^\d+$/.test(before)) query = query.lt('id', before)
  const { data, error } = await query
  if (error) return NextResponse.json({ error: 'The access record isn\'t available yet.' }, { status: 503 })
  return NextResponse.json({ entries: data, more: data.length === PAGE })
}

export const GET = audited('access-log', list)
