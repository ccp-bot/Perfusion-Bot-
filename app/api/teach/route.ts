import { NextRequest, NextResponse } from 'next/server'
import OpenAI from 'openai'
import { TIMEOUTS } from '../../lib/timeouts'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized } from '../../lib/auth'
import { notifyGroup } from '../../lib/notify'
import { audited } from '../../lib/accessLog'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY!, timeout: TIMEOUTS.embedding, maxRetries: 1 })


async function embed(text: string): Promise<number[] | null> {
  try {
    const res = await openai.embeddings.create({ model: 'text-embedding-3-small', input: text.slice(0, 8000) || ' ' })
    return res.data[0].embedding
  } catch { return null }
}

// POST /api/teach — save a taught rule at one of three scopes
//   scope: 'personal' | 'company' | 'global'
async function handlePOST(req: NextRequest) {
  // Who is calling comes from the verified session token, not from userId / userEmail / userRole in the body.
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const { scope, text, title, groupId, folder, action } = await req.json()
  const userId = caller.id
  const userEmail = caller.email
  const isSuperOwner = caller.isPlatformOwner
  const isAdmin = isManager(await getGroupRole(caller, groupId))

  // Create a persistent (empty) folder in COR Global — super-owner only.
  if (action === 'createFolder') {
    if (!isSuperOwner) return NextResponse.json({ error: 'Only the platform owner can manage global folders' }, { status: 403 })
    if (!folder) return NextResponse.json({ error: 'Missing folder' }, { status: 400 })
    const { error } = await supabase.from('documents').insert({
      content: '', category: 'Protocol', group_id: null, institution_id: 'GLOBAL',
      user_id: null, folder, source_file: '__folder__', archived: false, created_at: new Date().toISOString(),
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  const content = (text || '').toString().trim()
  if (!content) return NextResponse.json({ error: 'Nothing to save' }, { status: 400 })

  // ── Personal: a private note for this user ──
  if (scope === 'personal') {
    if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 400 })
    const embedding = await embed(content)
    const { error } = await supabase.from('documents').insert({
      content, embedding, category: 'Notes', user_id: userId,
      source_file: (title || 'Note').toString().slice(0, 200),
      institution_id: 'hospital_a', created_at: new Date().toISOString(),
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, savedTo: 'your personal notes' })
  }

  // ── Company: shared with the whole group + notify teammates ──
  if (scope === 'company') {
    if (!groupId) return NextResponse.json({ error: 'You are not part of a company/group' }, { status: 400 })
    if (!isAdmin && !isSuperOwner) return NextResponse.json({ error: 'Only owners and admins can teach the whole company' }, { status: 403 })
    const embedding = await embed(content)
    const { error } = await supabase.from('documents').insert({
      content, embedding, category: 'Protocol', group_id: groupId, institution_id: groupId,
      user_id: userId || null, folder: 'Team Rules', source_file: (title || 'Team rule').toString().slice(0, 200),
      archived: false, uploaded_by: userEmail || null, created_at: new Date().toISOString(),
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Notify every teammate (reuses the notifications table → red dot on Protocol).
    try {
      await notifyGroup({ groupId, category: 'Protocol', message: `New team rule: ${content.slice(0, 90)}`, createdByEmail: userEmail, createdByUserId: userId })
    } catch { /* notify failure shouldn't block the save */ }
    return NextResponse.json({ success: true, savedTo: 'your whole company (team notified)' })
  }

  // ── Global: platform-wide knowledge for every company (super-owner only) ──
  if (scope === 'global') {
    if (!isSuperOwner) return NextResponse.json({ error: 'Only the platform owner can teach COR globally' }, { status: 403 })
    const embedding = await embed(content)
    const { error } = await supabase.from('documents').insert({
      content, embedding, category: 'Protocol', group_id: null, institution_id: 'GLOBAL',
      user_id: null, folder: folder ? String(folder) : null, source_file: (title || 'Global rule').toString().slice(0, 200),
      archived: false, uploaded_by: userEmail || null, created_at: new Date().toISOString(),
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, savedTo: 'COR globally (all companies)' })
  }

  return NextResponse.json({ error: 'Unknown scope' }, { status: 400 })
}

// GET /api/teach — owner lists everything taught to COR globally
async function handleGET(req: NextRequest) {
  if (!(await getCaller(req))?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { data, error } = await supabase
    .from('documents')
    .select('id, content, folder, source_file, created_at')
    .eq('category', 'Protocol')
    .eq('institution_id', 'GLOBAL')
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ rules: [] })
  return NextResponse.json({ rules: data || [] })
}

// PATCH /api/teach { id, content?, folder? } — owner edits a global rule
async function handlePATCH(req: NextRequest) {
  if (!(await getCaller(req))?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { id, content, folder } = await req.json()
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const update: Record<string, any> = {}
  if (folder !== undefined) update.folder = folder ? String(folder).trim() || null : null
  if (content !== undefined) {
    update.content = String(content)
    update.embedding = await embed(String(content))
  }
  const { error } = await supabase.from('documents').update(update).eq('id', id).eq('institution_id', 'GLOBAL')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// DELETE /api/teach { id | folder } — owner removes a global rule, or a whole folder + its sub-folders
async function handleDELETE(req: NextRequest) {
  if (!(await getCaller(req))?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { id, folder } = await req.json()
  if (folder) {
    const r1 = await supabase.from('documents').delete().eq('institution_id', 'GLOBAL').eq('folder', folder)
    if (r1.error) return NextResponse.json({ error: r1.error.message }, { status: 500 })
    const r2 = await supabase.from('documents').delete().eq('institution_id', 'GLOBAL').like('folder', `${folder}/%`)
    if (r2.error) return NextResponse.json({ error: r2.error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const { error } = await supabase.from('documents').delete().eq('id', id).eq('institution_id', 'GLOBAL')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const POST = audited('teach', handlePOST)
export const GET = audited('teach', handleGET)
export const PATCH = audited('teach', handlePATCH)
export const DELETE = audited('teach', handleDELETE)
