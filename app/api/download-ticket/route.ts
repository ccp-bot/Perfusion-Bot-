import { NextRequest, NextResponse } from 'next/server'
import { getCaller, signDownloadTicket, unauthorized } from '../../lib/auth'

// Paths a ticket may open. Downloads are opened with a plain link, which can't send the session token.
const DOWNLOADS = new Set(['/api/export', '/api/checklists/download'])

// POST /api/download-ticket { path } → { ticket } — a 2-minute, single-path ticket for a file download link.
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.id) return unauthorized()
  const { path } = await req.json().catch(() => ({}))
  if (typeof path !== 'string' || !DOWNLOADS.has(path)) return NextResponse.json({ error: 'Unknown download' }, { status: 400 })
  return NextResponse.json({ ticket: signDownloadTicket(caller, path) })
}
