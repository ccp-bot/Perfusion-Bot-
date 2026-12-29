import { serverDb } from './auth'

// Original uploaded files (PDF, Word, ...) live in the private storage bucket 'originals'. They are only ever
// opened through a signed link that expires, made here AFTER the route has checked the caller may see the document.
//
// documents.file_path holds the path inside the bucket. Older rows hold the full public URL from when the bucket
// was public; originalsPath() accepts both, so no data migration is needed.
const BUCKET = 'originals'
const LINK_SECONDS = 10 * 60

/** The path inside the bucket, from a stored path or an old public URL. Null if it isn't one of our files. */
export function originalsPath(stored: string | null | undefined): string | null {
  const s = (stored || '').trim()
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) return s
  const after = s.split(`/${BUCKET}/`)[1]
  if (!after) return null
  const path = after.split('?')[0]
  try { return decodeURIComponent(path) } catch { return path }
}

/** A link to the file that stops working after 10 minutes, or null if it can't be made. */
export async function signedOriginalUrl(stored: string | null | undefined): Promise<string | null> {
  const path = originalsPath(stored)
  if (!path) return null
  const { data, error } = await serverDb.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS)
  if (error) { console.error('[originals] could not sign link', error.message); return null }
  return data?.signedUrl || null
}
