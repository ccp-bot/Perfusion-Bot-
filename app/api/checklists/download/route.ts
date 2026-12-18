import { NextRequest, NextResponse } from 'next/server'
import { getCaller, getGroupRole, serverDb as supabase, unauthorized, forbidden } from '../../../lib/auth'

const admin = supabase

// GET /api/checklists/download?id=xxx&ticket=… — redirect to a 5-minute signed download URL.
// Opened as a plain link, so the caller comes from a download ticket (app/lib/apiDownload.ts) or the session token.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')

  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })

  const caller = await getCaller(req)
  if (!caller) return unauthorized()

  const { data: file } = await supabase
    .from('checklist_files')
    .select('file_path, file_name, group_id')
    .eq('id', id)
    .single()

  if (!file) return NextResponse.json({ error: 'File not found' }, { status: 404 })
  if (!(await getGroupRole(caller, file.group_id))) return forbidden('Not a member of this group')

  const { data: signedUrl, error } = await admin.storage
    .from('checklists')
    .createSignedUrl(file.file_path, 300) // 5 minute expiry

  if (error || !signedUrl) return NextResponse.json({ error: 'Could not generate download link' }, { status: 500 })

  return NextResponse.redirect(signedUrl.signedUrl)
}
