import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, serverDb as supabase, unauthorized, forbidden } from '../../lib/auth'
import { referenceBook } from '../../lib/referenceLibrary'
import { signedOriginalUrl } from '../../lib/originals'
import { audited } from '../../lib/accessLog'


// GET /api/document?name=<source_file>&groupId=&userId= — reassemble a saved document's full text
// from its chunks, so the user can view the exact file COR cited. Scoped to what they can see.
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const name = searchParams.get('name')
  const groupId = searchParams.get('groupId')
  if (!name) return NextResponse.json({ error: 'Missing name' }, { status: 400 })
  // Verified caller; a groupId counts only if they belong to that hospital.
  const caller = await getCaller(req)
  if (!caller) return unauthorized()
  const userId = caller.id
  if (groupId && !(await getGroupRole(caller, groupId))) return forbidden('Not a member of this group')

  async function fetchRows(sel: string) {
    return supabase.from('documents').select(sel).eq('source_file', name).order('created_at', { ascending: true })
  }
  // Try to include file_path; fall back if that column hasn't been added yet.
  let { data, error }: any = await fetchRows('content, group_id, institution_id, user_id, category, folder, created_at, archived, file_path')
  if (error) ({ data, error } = await fetchRows('content, group_id, institution_id, user_id, category, folder, created_at, archived'))

  if (error || !data || data.length === 0) {
    return NextResponse.json({ error: 'Document not found' }, { status: 404 })
  }

  // Strict isolation: only platform-global docs, the user's own group, or their own personal docs.
  const visible = data.filter((d: any) =>
    !d.archived &&
    // A WhatsApp / team chat export is private to the person who uploaded it, even inside their hospital.
    (d.category !== 'TeamChat' || (!!userId && String(d.user_id) === String(userId))) && (
      d.institution_id === 'GLOBAL' ||
      (groupId && String(d.group_id) === String(groupId)) ||
      (userId && d.user_id && String(d.user_id) === String(userId))
    )
  )
  if (visible.length === 0) return NextResponse.json({ error: 'Not authorized to view this document' }, { status: 403 })

  // Published textbooks (audit F6): COR may cite them and quote a sentence or two, but never hand out the book.
  // Opening one shows its full reference instead of reassembling its text from the chunks.
  if (visible.every((d: any) => d.category === 'Textbook')) {
    const book = referenceBook(name)
    const content = [
      book ? book.citation : name,
      '',
      'This is a published textbook in the COR reference library. COR answers from it in its own words and cites it, so the full text is not shown here. Please refer to your own copy of the book for the full passage.',
    ].join('\n')
    return NextResponse.json({ name, content, fileUrl: null, category: 'Textbook', folder: null })
  }

  const content = visible.map((d: any) => (d.content || '').trim()).filter(Boolean).join('\n\n')
  const fileUrl = await signedOriginalUrl(visible.map((d: any) => d.file_path).find((u: any) => u))
  return NextResponse.json({ name, content, fileUrl, category: visible[0].category, folder: visible[0].folder })
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const GET = audited('documents', handleGET)
