import { NextRequest, NextResponse } from 'next/server'
import { supabaseFetch } from '../../../lib/timeouts'
import { createClient } from '@supabase/supabase-js'

// Uses the service-role key so it can delete the auth account itself.
// SUPABASE_SERVICE_ROLE_KEY must be set in the environment (Vercel + .env.local).
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: supabaseFetch() } }
)

// POST /api/account/delete — permanently delete the signed-in user's own account and personal data.
// The account to delete comes from the caller's session token (Authorization: Bearer <access token>),
// never from the request body, so nobody can delete someone else's account by sending their id.
export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!token) return NextResponse.json({ error: 'Please sign in again, then try deleting your account.' }, { status: 401 })

  const { data: { user }, error: authErr } = await admin.auth.getUser(token)
  if (authErr || !user) return NextResponse.json({ error: 'Your session has expired. Please sign in again, then try deleting your account.' }, { status: 401 })

  const userId = user.id
  const email = user.email

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: 'Account deletion is not configured yet. Add SUPABASE_SERVICE_ROLE_KEY to the environment.' },
      { status: 500 }
    )
  }

  // Remove the user's personal data first.
  // Original files behind the documents they uploaded (storage bucket 'originals').
  // Look these up before the document rows are deleted; many rows (chunks) share one file.
  try {
    const { data: files } = await admin.from('documents').select('file_path').eq('user_id', userId).not('file_path', 'is', null)
    const paths = Array.from(new Set((files || [])
      .map((f: any) => String(f.file_path || '').split('/originals/')[1])
      .filter(Boolean)
      .map((p: string) => decodeURIComponent(p.split('?')[0]))))
    for (let i = 0; i < paths.length; i += 500) {
      await admin.storage.from('originals').remove(paths.slice(i, i + 500))
    }
  } catch { /* storage is optional; never block account deletion on it */ }
  await admin.from('documents').delete().eq('user_id', userId)
  // Their case logs; each case's timeline (case_events) goes with it (ON DELETE CASCADE).
  await admin.from('cases').delete().eq('user_id', userId)
  await admin.from('conversations').delete().eq('user_id', userId)
  await admin.from('group_members').delete().eq('user_id', userId)
  if (email) await admin.from('group_members').delete().eq('email', email)
  await admin.from('profiles').delete().eq('user_id', userId)

  // Finally, delete the auth account itself.
  const { error } = await admin.auth.admin.deleteUser(userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}
