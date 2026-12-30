import type { NextRequest } from 'next/server'
import { callerOf, serverDb } from './auth'

// Record of who viewed or changed case data (HIPAA audit controls). Wrap a route's handlers:
//   export const GET = audited('cases', getCases)
// One row per request: who, when, what they did, which records, and whether it was allowed.
// Only record ids are kept (UUIDs or whole numbers), never names, search words or record text.
// Table: supabase-access-log.sql. If the table is missing or the write fails, the request still works and the
// failure goes to the server log as [access-log].

export type AccessAction = 'view' | 'create' | 'change' | 'delete'
const ACTIONS: Record<string, AccessAction> = { GET: 'view', HEAD: 'view', POST: 'create', PUT: 'change', PATCH: 'change', DELETE: 'delete' }

const MAX_IDS = 500
const MAX_BODY = 1_000_000 // don't read a second copy of big uploads
const WRITE_LIMIT_MS = 3_000
const ID = /^(\d{1,19}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i

function safeId(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null
  const s = String(v)
  return ID.test(s) ? s : null
}

/** Record ids named in a request or answer: its own ids, and those of the rows directly inside it. */
export function recordIds(value: unknown): string[] {
  const out = new Set<string>()
  const take = (o: unknown) => {
    if (!o || typeof o !== 'object') return
    const r = o as Record<string, unknown>
    for (const k of ['id', 'caseId', 'case_id', 'targetUserId']) {
      const id = safeId(r[k])
      if (id && out.size < MAX_IDS) out.add(id)
    }
  }
  take(value)
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) {
      if (Array.isArray(inner)) inner.forEach(take)
      else take(inner)
    }
  }
  return [...out]
}

async function jsonOf(m: Request | Response): Promise<unknown> {
  if (!(m.headers.get('content-type') || '').includes('application/json')) return null
  if (Number(m.headers.get('content-length') || 0) > MAX_BODY) return null
  try { return await m.json() } catch { return null }
}

let pausedUntil = 0
async function save(row: Record<string, unknown>) {
  if (Date.now() < pausedUntil) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const slow = new Promise<{ error: { code: string } }>(r => { timer = setTimeout(() => r({ error: { code: 'timeout' } }), WRITE_LIMIT_MS) })
    const { error } = await Promise.race([serverDb.from('access_log').insert(row), slow])
    if (!error) return
    // Table not created yet: stay quiet for a few minutes instead of failing on every request.
    if (error.code === 'PGRST205' || error.code === '42P01') pausedUntil = Date.now() + 5 * 60_000
    console.error('[access-log] not saved', error.code)
  } catch { console.error('[access-log] not saved') }
  finally { clearTimeout(timer) }
}

type Handler = (req: NextRequest) => Promise<Response>

export function audited(area: string, handler: Handler, as?: AccessAction): Handler {
  return async (req) => {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
    // Copies are taken before the handler reads the body, and read only after it has answered.
    const copy = hasBody && (req.headers.get('content-type') || '').includes('application/json')
      && Number(req.headers.get('content-length') || 0) <= MAX_BODY ? req.clone() : null
    let res: Response | null = null
    try {
      res = await handler(req)
      return res
    } finally {
      const caller = callerOf(req)
      // No verified caller = nothing was shown (401), and nobody to name.
      if (caller) {
        try {
          const query = Object.fromEntries(new URL(req.url).searchParams)
          const [sent, answered] = await Promise.all([copy ? jsonOf(copy) : null, res ? jsonOf(res.clone()) : null])
          const body = (sent && typeof sent === 'object' ? sent : {}) as Record<string, unknown>
          await save({
            user_id: caller.id,
            email: caller.viaServiceKey ? 'server key' : caller.email,
            action: as || ACTIONS[req.method] || 'view',
            area,
            // Reading the log itself: its row ids are not patient records.
            record_ids: area === 'access-log' ? [] : [...new Set([...recordIds(query), ...recordIds({ ...body, messages: undefined }), ...recordIds(answered)])].slice(0, MAX_IDS),
            group_id: safeId(body.groupId) || safeId(query.groupId),
            status: res?.status ?? 500,
            ip: (req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64) || null,
            device: (req.headers.get('user-agent') || '').slice(0, 200) || null,
          })
        } catch { console.error('[access-log] not saved') }
      }
    }
  }
}
