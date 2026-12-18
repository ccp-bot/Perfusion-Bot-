import { serverDb as supabase } from './auth'

// Creates an unread notification for every member of a group except the person who made the change.
// Called directly by server routes (upload, teach, chat) — no HTTP round trip, so no token is needed.
export async function notifyGroup(input: {
  groupId: string
  category: string
  message?: string | null
  createdByEmail?: string | null
  createdByUserId?: string | null
}): Promise<{ error?: string }> {
  const { groupId, category, message, createdByEmail, createdByUserId } = input

  // Get all group members (rows may store only an email, with user_id null).
  const { data: members } = await supabase
    .from('group_members')
    .select('user_id, email')
    .eq('group_id', groupId)

  if (!members || members.length === 0) return {}

  // Resolve each member's user_id — look up emails in profiles when the membership row has no user_id.
  const emailsToResolve = members.filter(m => !m.user_id && m.email).map(m => (m.email || '').toLowerCase())
  const emailToId: Record<string, string> = {}
  if (emailsToResolve.length > 0) {
    const { data: profs } = await supabase.from('profiles').select('user_id, email').in('email', emailsToResolve)
    for (const p of (profs || [])) if (p.email && p.user_id) emailToId[p.email.toLowerCase()] = p.user_id
  }

  const targetIds = new Set<string>()
  for (const m of members) {
    const uid = m.user_id || emailToId[(m.email || '').toLowerCase()]
    if (uid && uid !== createdByUserId) targetIds.add(uid)
  }
  if (targetIds.size === 0) return {}

  const notifications = Array.from(targetIds).map(uid => ({
    user_id: uid,
    group_id: groupId,
    category,
    message: message || `New ${category} entry added`,
    created_by_email: createdByEmail || 'Unknown',
    read: false,
  }))

  const { error } = await supabase.from('notifications').insert(notifications)
  return error ? { error: error.message } : {}
}
