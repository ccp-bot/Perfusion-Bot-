import { NextRequest, NextResponse } from 'next/server'
import { getCaller, serverDb as supabase, unauthorized } from '../../lib/auth'
import { audited } from '../../lib/accessLog'

// POST /api/reports — a user flags a wrong COR answer (goes to the platform owner)
async function handlePOST(req: NextRequest) {
  // The reporter is whoever is signed in (verified token), not a userId / email sent in the body.
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const userId = caller.id
  const userEmail = caller.email
  const { groupId, question, corAnswer, whatsWrong, suggestedAnswer } = await req.json()
  if (!whatsWrong?.trim() && !suggestedAnswer?.trim()) {
    return NextResponse.json({ error: 'Tell us what was wrong (or the correct answer).' }, { status: 400 })
  }
  const { error } = await supabase.from('reports').insert({
    user_id: userId || null,
    user_email: userEmail || null,
    group_id: groupId || null,
    question: (question || '').slice(0, 4000),
    cor_answer: (corAnswer || '').slice(0, 8000),
    whats_wrong: (whatsWrong || '').slice(0, 4000),
    suggested_answer: (suggestedAnswer || '').slice(0, 4000),
    status: 'open',
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// GET /api/reports?status=open — owner-only list of reports
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  if (!(await getCaller(req))?.isPlatformOwner) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  }
  const status = searchParams.get('status') || 'open'
  const { data, error } = await supabase
    .from('reports')
    .select('id, user_email, group_id, question, cor_answer, whats_wrong, suggested_answer, status, created_at')
    .eq('status', status)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) return NextResponse.json({ reports: [] })
  return NextResponse.json({ reports: data || [] })
}

// PATCH /api/reports — owner resolves/dismisses a report
async function handlePATCH(req: NextRequest) {
  if (!(await getCaller(req))?.isPlatformOwner) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  }
  const { id, status } = await req.json()
  const { error } = await supabase.from('reports').update({ status }).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const POST = audited('reports', handlePOST)
export const GET = audited('reports', handleGET)
export const PATCH = audited('reports', handlePATCH)
