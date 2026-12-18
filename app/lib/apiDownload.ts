'use client'

// Opens a COR file download (e.g. /api/export?…) in a new tab. A plain link can't send the session token, so
// this first asks the server for a 2-minute download ticket (app/api/download-ticket) and adds it to the URL.
// The tab is opened straight from the tap, before any await, so pop-up blockers allow it.
export async function openApiDownload(pathWithQuery: string): Promise<void> {
  const win = window.open('', '_blank')
  try {
    const path = pathWithQuery.split('?')[0]
    const res = await fetch('/api/download-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    })
    const { ticket, error } = await res.json()
    if (!res.ok || !ticket) throw new Error(error || 'Please sign in again.')
    const url = `${pathWithQuery}${pathWithQuery.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(ticket)}`
    if (win) win.location.href = url
    else window.open(url, '_blank')
  } catch (e: unknown) {
    win?.close()
    alert(e instanceof Error ? e.message : "Couldn't open the file. Try again.")
  }
}
