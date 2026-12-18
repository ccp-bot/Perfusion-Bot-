import { NextRequest, NextResponse } from 'next/server'
import OpenAI from 'openai'
import { randomUUID } from 'crypto'
import { getCaller, getGroupRole, isManager, serverDb, unauthorized } from '../../lib/auth'

// Server-side writes use the service-role client. Who is calling comes from the verified session token
// (app/lib/auth.ts), never from the userId / userEmail / userRole fields of the form.
const supabase = serverDb
const admin = serverDb
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })

// If a .txt looks like a WhatsApp "Export chat" file, reformat it into clean "date — Name: message"
// lines (joining multi-line messages, dropping media/system noise) so COR can reason over it.
function maybeCleanWhatsApp(raw: string): string {
  const lines = raw.split(/\r?\n/)
  // iOS:  [7/15/26, 3:04:12 PM] Name: msg     Android: 7/15/26, 3:04 PM - Name: msg
  const ios = /^\u200E?\[(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+[\d:.\sapmAPM]+\]\s*([^:]{1,60}?):\s?(.*)$/
  const android = /^(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+[\d:.\sapmAPM]+\s-\s([^:]{1,60}?):\s?(.*)$/
  const dropText = /^(<Media omitted>|image omitted|video omitted|audio omitted|sticker omitted|GIF omitted|This message was deleted|You deleted this message|Missed voice call|Missed video call|null)$/i
  const out: string[] = []
  let cur: { date: string, who: string, text: string } | null = null
  let matches = 0
  const flush = () => { if (cur && cur.text.trim() && !dropText.test(cur.text.trim())) out.push(`${cur.date} — ${cur.who}: ${cur.text.trim()}`); cur = null }
  for (const line of lines) {
    const m = line.match(ios) || line.match(android)
    if (m) { matches++; flush(); cur = { date: m[1], who: m[2].trim(), text: m[3] || '' } }
    else if (cur && line.trim()) cur.text += ' ' + line.trim() // continuation of the previous message
  }
  flush()
  if (matches < 3) return raw // not a WhatsApp export — leave it untouched
  return `Team WhatsApp chat export (${out.length} messages).\n\n` + out.join('\n')
}

// Split text into chunks of roughly maxChars, breaking on paragraph boundaries
function chunkText(text: string, maxChars = 1500): string[] {
  const paragraphs = text.split(/\n\s*\n/)
  const chunks: string[] = []
  let current = ''

  for (const para of paragraphs) {
    const trimmed = para.trim()
    if (!trimmed) continue

    if (current.length + trimmed.length > maxChars && current.length > 0) {
      chunks.push(current.trim())
      current = ''
    }
    current += (current ? '\n\n' : '') + trimmed
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

// POST /api/upload — upload a file or manual entry to the knowledge base
export async function POST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller) return unauthorized()

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  const manualContent = formData.get('content') as string | null
  const category = formData.get('category') as string
  const groupId = (formData.get('groupId') as string) || ''
  const folder = formData.get('folder') as string
  const scope = formData.get('scope') as string
  // Identity comes from the verified token. The service-key script caller has no user id.
  const userId = caller.id || ''
  const userEmail = caller.email

  if (!category) {
    return NextResponse.json({ error: 'Missing category' }, { status: 400 })
  }

  // GLOBAL scope = platform-wide reference (e.g. IFUs) visible to every hospital. Platform owner only.
  const isGlobal = scope === 'global' && caller.isPlatformOwner
  if (scope === 'global' && !isGlobal) {
    return NextResponse.json({ error: 'Only the platform owner can add global knowledge' }, { status: 403 })
  }
  if (!isGlobal && !userId) {
    return NextResponse.json({ error: 'Sign in as a user to add hospital or personal content' }, { status: 400 })
  }

  // A hospital upload needs the caller to belong to that hospital.
  const role = await getGroupRole(caller, groupId)
  if (!isGlobal && groupId && !role) {
    return NextResponse.json({ error: 'You are not a member of that hospital' }, { status: 403 })
  }

  // Personal categories — any signed-in user can add their own.
  // Other categories (Protocol, Policy, etc.) are shared institutional content — owner/admin only.
  const personalCategories = ['Logbook', 'Case Notes', 'Notes']
  if (!isGlobal && !personalCategories.includes(category) && !isManager(role)) {
    return NextResponse.json({ error: 'Only owners and admins can upload content' }, { status: 403 })
  }

  let textContent = ''
  let fileName = 'Manual Entry'
  let fileBuffer: Buffer | null = null
  let fileType = ''
  let fileUrl: string | null = null

  if (file) {
    fileName = file.name
    fileType = file.type || ''
    const buffer = Buffer.from(await file.arrayBuffer())
    fileBuffer = buffer
    const ext = file.name.split('.').pop()?.toLowerCase()

    try {
      if (ext === 'pdf') {
        // unpdf — serverless-friendly PDF text extraction (pdf-parse/pdf.js crash on Vercel).
        const { extractText, getDocumentProxy } = await import('unpdf')
        const pdf = await getDocumentProxy(new Uint8Array(buffer))
        const { text } = await extractText(pdf, { mergePages: true })
        textContent = Array.isArray(text) ? text.join('\n') : (text || '')
      } else if (ext === 'docx' || ext === 'doc') {
        const mammoth = await import('mammoth')
        const result = await mammoth.extractRawText({ buffer })
        textContent = result.value
      } else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
        const XLSX = await import('xlsx')
        const workbook = XLSX.read(buffer, { type: 'buffer' })
        const sheets: string[] = []
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName]
          sheets.push(`Sheet: ${sheetName}\n${XLSX.utils.sheet_to_csv(sheet)}`)
        }
        textContent = sheets.join('\n\n')
      } else if (ext === 'txt') {
        textContent = maybeCleanWhatsApp(buffer.toString('utf-8'))
      } else if (ext === 'zip') {
        // WhatsApp "Export Chat" often bundles the conversation as a .zip containing _chat.txt.
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(buffer)
        const names = Object.keys(zip.files).filter(n => !zip.files[n].dir && /\.txt$/i.test(n))
        const pick = names.find(n => /_chat\.txt$/i.test(n)) || names[0]
        if (!pick) return NextResponse.json({ error: 'No chat text (.txt) was found inside that zip.' }, { status: 400 })
        textContent = maybeCleanWhatsApp(await zip.files[pick].async('string'))
      } else {
        return NextResponse.json({ error: `Unsupported file type: .${ext}` }, { status: 400 })
      }
    } catch (err: any) {
      return NextResponse.json({ error: `Failed to parse file: ${err.message}` }, { status: 500 })
    }
  } else if (manualContent) {
    // Form fields normalize newlines to CRLF over the wire — store clean LF.
    textContent = manualContent.replace(/\r\n/g, '\n')
  } else {
    return NextResponse.json({ error: 'No file or content provided' }, { status: 400 })
  }

  if (!textContent.trim()) {
    return NextResponse.json({ error: 'No text content could be extracted' }, { status: 400 })
  }

  // TeamChat (e.g. a WhatsApp export) is a single refreshable document per hospital — a new import
  // fully REPLACES the old one, so there are never stale duplicates.
  if (category === 'TeamChat' && groupId) {
    await supabase.from('documents').delete().eq('category', 'TeamChat').eq('group_id', groupId)
  }

  // Re-uploading a Protocol/Policy file with the same name = a new version.
  // Archive the previous version: keep it viewable, but remove its embeddings so
  // COR no longer searches it (only the current version drives answers).
  if (file && (category === 'Protocol' || category === 'Policy')) {
    let arch = supabase.from('documents').update({ archived: true, embedding: null })
      .eq('category', category).eq('source_file', fileName).eq('archived', false)
    if (groupId) arch = arch.eq('group_id', groupId)
    await arch
  }
  // Same for the Global Library (IFUs): re-uploading a file with the same name in the same folder
  // archives the old revision instead of stacking two versions that COR would both search.
  if (file && isGlobal) {
    let arch = supabase.from('documents').update({ archived: true, embedding: null })
      .eq('institution_id', 'GLOBAL').eq('category', category).eq('source_file', fileName).eq('archived', false)
    arch = folder ? arch.eq('folder', folder) : arch.is('folder', null)
    await arch
  }

  // Global Library chunks (IFUs) get a device header on every chunk. IFU text from different devices
  // reads almost the same, so without it a chunk like "max flow 7 L/min" can't be tied to its device.
  // The header comes from the folder (manufacturer) and the file name, e.g.
  // "Getinge - Cardiohelp HLS Set Advanced - IFU rev 2.3 (2025-01) - US.pdf".
  const docLabel = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim()
  const chunkHeader = isGlobal
    ? `[Global Library · ${folder ? `${folder} · ` : ''}${docLabel}]\n`
    : ''

  // Save the ORIGINAL file to storage so it can be viewed later (real PDF/Word/image), not just text.
  if (file && fileBuffer) {
    try {
      await admin.storage.createBucket('originals', { public: true }).then(() => {}).catch(() => {})
      const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
      const path = `${groupId || userId || 'x'}/${randomUUID()}-${safe}`
      const { error: upErr } = await admin.storage.from('originals').upload(path, fileBuffer, { contentType: fileType || 'application/octet-stream', upsert: true })
      if (!upErr) {
        const { data: pub } = admin.storage.from('originals').getPublicUrl(path)
        fileUrl = pub?.publicUrl || null
      }
    } catch { /* storage is optional — the extracted text is still saved */ }
  }

  // Chunk the text
  const chunks = chunkText(textContent)
  let savedCount = 0
  let lastError = ''

  for (const rawChunk of chunks) {
    const chunk = chunkHeader + rawChunk
    // Embedding is only needed for AI search — if it fails, still save the entry.
    let embedding: number[] | null = null
    try {
      const embeddingRes = await openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: chunk,
      })
      embedding = embeddingRes.data[0].embedding
    } catch (e: any) {
      lastError = `Embedding failed: ${e?.message || 'unknown error'}`
    }

    const { error } = await supabase.from('documents').insert({
      content: chunk,
      embedding,
      institution_id: isGlobal ? 'GLOBAL' : (groupId || 'hospital_a'),
      category,
      user_id: isGlobal ? null : userId,
      group_id: isGlobal ? null : (groupId || null),
      source_file: fileName,
      folder: folder || null,
      uploaded_by: userEmail || null,
      file_path: fileUrl,
      created_at: new Date().toISOString(),
    })

    if (!error) savedCount++
    else lastError = error.message
  }

  if (savedCount === 0) {
    return NextResponse.json({ error: lastError || 'Could not save entry' }, { status: 500 })
  }

  // Notify group members if Protocol or Policy
  if (groupId && (category === 'Protocol' || category === 'Policy')) {
    const origin = req.headers.get('origin') || req.headers.get('host') || ''
    const baseUrl = origin.startsWith('http') ? origin : `https://${origin}`
    try {
      await fetch(`${baseUrl}/api/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupId,
          category,
          message: `New ${category} uploaded: ${fileName} (${savedCount} sections)`,
          createdByEmail: userEmail,
          createdByUserId: userId,
        })
      })
    } catch { /* ignore */ }
  }

  return NextResponse.json({ success: true, chunks: savedCount, fileName })
}
