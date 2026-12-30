import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, isManager, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import { audited } from '../../lib/accessLog'


// GET /api/logbook?userId=xxx&category=yyy&groupId=zzz
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const category = searchParams.get('category')
  const groupId = searchParams.get('groupId')
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  if (groupId && !(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  function build(selectStr: string) {
    let q = supabase.from('documents').select(selectStr).order('created_at', { ascending: false })
    if (category) q = q.eq('category', category)
    if (groupId) q = q.or(`group_id.eq.${groupId},user_id.eq.${userId}`)
    else q = q.eq('user_id', userId)
    // A WhatsApp / team chat export is private to the person who uploaded it, even inside their hospital.
    q = q.or(`category.is.null,category.neq.TeamChat,user_id.eq.${userId}`)
    return q
  }

  // Try the full select; fall back if the newer columns (folder/archived) aren't added yet.
  let { data, error } = await build('id, content, category, created_at, user_id, group_id, source_file, folder, archived, uploaded_by')
  if (error) {
    const r = await build('id, content, category, created_at, user_id, group_id, source_file, uploaded_by')
    data = r.data; error = r.error
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ entries: data || [] })
}

// POST /api/logbook — create an (empty) folder so it persists before any case is added.
// Stored as a placeholder document (source_file '__folder__', empty content, no embedding).
async function handlePOST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { action, category, folder, groupId } = await req.json()
  if (action !== 'createFolder' || !folder || !category) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  }
  // Company folders are owner/admin-only; personal folders are the user's own.
  if (groupId && !isManager(await getGroupRole(caller, groupId))) {
    return NextResponse.json({ error: 'Only owners and admins can create company folders' }, { status: 403 })
  }
  const { error } = await supabase.from('documents').insert({
    content: '',
    category,
    folder,
    source_file: '__folder__',
    user_id: userId || null,
    group_id: groupId || null,
    institution_id: groupId || 'hospital_a',
    archived: false,
    created_at: new Date().toISOString(),
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// PATCH /api/logbook — append a timestamped note, OR move an entry to a folder.
async function handlePATCH(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id, note, setFolder } = await req.json()

  // Move-to-folder: setFolder is a string ('' = Unfiled). Owner/admin of the entry's group or the case owner can move.
  if (setFolder !== undefined && id) {
    const { data: e } = await supabase.from('documents').select('user_id, group_id').eq('id', id).maybeSingle()
    if (!e) return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
    if (e.user_id !== userId && !isManager(await getGroupRole(caller, e.group_id))) return forbidden('You can only move your own entries')
    const { error } = await supabase.from('documents').update({ folder: setFolder || null }).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (!id || !note) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // Get existing content
  const { data: entry } = await supabase
    .from('documents')
    .select('content, user_id')
    .eq('id', id)
    .single()

  if (!entry) return NextResponse.json({ error: 'Entry not found' }, { status: 404 })

  // Only the owner of the case note can add notes
  if (entry.user_id !== userId) {
    return NextResponse.json({ error: 'You can only add notes to your own entries' }, { status: 403 })
  }

  const timestamp = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  const appendedContent = `${entry.content}\n\n[${timestamp}] ${note}`

  const { error } = await supabase
    .from('documents')
    .update({ content: appendedContent })
    .eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, content: appendedContent })
}

// DELETE /api/logbook
async function handleDELETE(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const userId = caller.id
  const { id, sourceFile, category, groupId, folder } = await req.json()
  const manager = isManager(await getGroupRole(caller, groupId))

  // Bulk delete a whole protocol/policy file (all chunks + versions) — owner/admin only.
  if (sourceFile && category) {
    // With a group: that group's owner/admin. Without one: only the caller's own personal copies.
    if (groupId && !manager) {
      return NextResponse.json({ error: 'Only owners and admins can delete shared content' }, { status: 403 })
    }
    let del = supabase.from('documents').delete().eq('category', category).eq('source_file', sourceFile)
    del = groupId ? del.eq('group_id', groupId) : del.eq('user_id', userId)
    const { error } = await del
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  // Delete an entire folder AND everything nested under it (sub-folders + files + versions).
  // Company content (groupId) is owner/admin-only; personal content (no group) deletes the user's own.
  if (folder && category) {
    const scope = (q: any) => groupId ? q.eq('group_id', groupId) : q.eq('user_id', userId)
    if (groupId) {
      if (!manager) {
        return NextResponse.json({ error: 'Only owners and admins can delete shared content' }, { status: 403 })
      }
    }
    // The folder itself (exact match)…
    const r1 = await scope(supabase.from('documents').delete().eq('category', category).eq('folder', folder))
    if (r1.error) return NextResponse.json({ error: r1.error.message }, { status: 500 })
    // …and every sub-folder beneath it (paths like "folder/anything").
    const r2 = await scope(supabase.from('documents').delete().eq('category', category).like('folder', `${folder}/%`))
    if (r2.error) return NextResponse.json({ error: r2.error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (!id) return NextResponse.json({ error: 'Missing ID' }, { status: 400 })

  // Ownership check — your own entry, or owner/admin of the group the entry belongs to.
  const { data: entry } = await supabase
    .from('documents')
    .select('user_id, group_id, institution_id')
    .eq('id', id)
    .maybeSingle()
  if (!entry) return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
  const entryManager = entry.institution_id === 'GLOBAL'
    ? caller.isPlatformOwner
    : isManager(await getGroupRole(caller, entry.group_id))
  if (entry.user_id !== userId && !entryManager) {
    return NextResponse.json({ error: 'You can only delete your own entries' }, { status: 403 })
  }

  const { error } = await supabase.from('documents').delete().eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('logbook', handleGET)
export const POST = audited('logbook', handlePOST)
export const PATCH = audited('logbook', handlePATCH)
export const DELETE = audited('logbook', handleDELETE)
