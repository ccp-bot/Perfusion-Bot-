// Run: npx tsx scripts/test-security.mts   (no network, no keys)
// Two-step rule, idle sign-out rule, and what the access record keeps.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:59999'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-for-test'
const { owesSecondStep, getCaller, serverDb } = await import('../app/lib/auth')
const { audited, recordIds } = await import('../app/lib/accessLog')
const { idleLimitMs, idleState } = await import('../app/lib/idle')

let ok = 0, bad = 0
const is = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) ok++
  else { bad++; console.error('FAIL', name, '\n  got ', JSON.stringify(got), '\n  want', JSON.stringify(want)) }
}
const token = (aal?: string) => `h.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.s`
const on = [{ status: 'verified' }], started = [{ status: 'unverified' }]
is('password only, not turned on', owesSecondStep(token('aal1'), []), false)
is('setup never finished', owesSecondStep(token('aal1'), started), false)
is('turned on, code missing', owesSecondStep(token('aal1'), on), true)
is('turned on, code given', owesSecondStep(token('aal2'), on), false)
is('turned on, unreadable token', owesSecondStep('garbage', on), true)
is('turned on, no level', owesSecondStep(token(), on), true)
is('required, not set up', owesSecondStep(token('aal1'), [], true), true)
is('required, done', owesSecondStep(token('aal2'), on, true), false)

const MIN = 60_000
is('idle: not set', idleLimitMs(undefined, '/'), 0)
is('idle: zero', idleLimitMs('0', '/'), 0)
is('idle: nonsense', idleLimitMs('abc', '/'), 0)
is('idle: 15', idleLimitMs('15', '/'), 15 * MIN)
is('idle: charting waits longer', idleLimitMs('15', '/chart'), 60 * MIN)
is('idle: /charts is not charting', idleLimitMs('15', '/charts'), 15 * MIN)
is('state: off', idleState(0, 1e12, 0), 'active')
is('state: unknown', idleState(null, 1e12, 15 * MIN), 'active')
is('state: 13:59', idleState(0, 14 * MIN - 1, 15 * MIN), 'active')
is('state: 14:00', idleState(0, 14 * MIN, 15 * MIN), 'warn')
is('state: 15:00', idleState(0, 15 * MIN, 15 * MIN), 'expired')

const A = '11111111-2222-4333-8444-555555555555', B = '66666666-7777-4888-8999-000000000000'
is('ids: list', recordIds({ cases: [{ id: A, last_name: 'Smith' }, { id: B }] }), [A, B])
is('ids: one', recordIds({ case: { id: A } }), [A])
is('ids: event keeps its case', recordIds({ event: { id: B, case_id: A } }), [B, A])
is('ids: a name is never kept', recordIds({ id: 'John Smith', caseId: 'MRN 12345' }), [])

// What the wrapper writes, with the database call replaced.
const rows: Record<string, unknown>[] = []
let failWith: { code: string } | null = null
const from = serverDb.from.bind(serverDb)
serverDb.from = ((t: string) => t === 'access_log' ? { insert: async (r: Record<string, unknown>) => { rows.push(r); return { error: failWith } } } : from(t)) as typeof serverDb.from
const auth = { authorization: 'Bearer service-key-for-test', 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1, 10.0.0.2' }
const make = (method: string, url: string, body?: unknown, headers: Record<string, string> = auth) =>
  new Request(`http://cor.test${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }) as never

const save = audited('cases', async req => {
  const body = await req.json(); await getCaller(req)
  return Response.json({ case: { id: A, last_name: body.last_name } })
})
const saved = await save(make('PATCH', '/api/cases', { id: A, last_name: 'Smith', notes: 'chest pain', groupId: 7 }))
is('answer is untouched', await saved.json(), { case: { id: A, last_name: 'Smith' } })
const r = rows[0]
is('row', [r.action, r.area, r.record_ids, r.group_id, r.status, r.ip, r.email], ['change', 'cases', [A], '7', 200, '10.0.0.1', 'server key'])
is('no patient words in the row', /smith|chest/i.test(JSON.stringify(r)), false)

await audited('cases', async () => new Response(null, { status: 401 }))(make('GET', '/api/cases', undefined, {}))
is('signed-out request adds no row', rows.length, 1)
await audited('cases', async req => { await getCaller(req); return Response.json({ error: 'no' }, { status: 403 }) })(make('GET', `/api/cases?id=${A}&name=Smith`))
is('refusal is kept', [rows[1].status, rows[1].record_ids, JSON.stringify(rows[1]).includes('Smith')], [403, [A], false])
let threw = false
try { await audited('cases', async req => { await getCaller(req); throw new Error('boom') })(make('DELETE', `/api/cases?id=${A}`)) } catch { threw = true }
is('crash still recorded and still thrown', [threw, rows[2].action, rows[2].status], [true, 'delete', 500])

const err = console.error; console.error = () => {}
failWith = { code: '42P01' }
const answer = await save(make('PATCH', '/api/cases', { id: A, last_name: 'Lee' }))
is('missing table does not break the request', [answer.status, (await answer.json()).case.last_name], [200, 'Lee'])
const n = rows.length
await save(make('PATCH', '/api/cases', { id: A, last_name: 'Lee' }))
is('and it stops trying for a while', rows.length, n)
console.error = err

console.log(`${ok} passed, ${bad} failed`)
process.exit(bad ? 1 : 0)
