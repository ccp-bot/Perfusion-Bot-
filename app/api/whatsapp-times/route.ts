import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getCaller, serverDb as supabase } from '../../lib/auth'
import { audited } from '../../lib/accessLog'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY!, timeout: 100_000, maxRetries: 1 })

// POST /api/whatsapp-times — pull IN/OUT times out of the owner's WhatsApp chat into structured rows.
async function handlePOST(req: NextRequest) {
  const caller = await getCaller(req)
  if (!caller?.isPlatformOwner) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { groupId } = await req.json()
  const userId = caller.id
  if (!groupId || !userId) return NextResponse.json({ error: 'Missing hospital or user' }, { status: 400 })

  const { data: tc } = await supabase.from('documents')
    .select('content, created_at').eq('category', 'TeamChat').eq('group_id', groupId).eq('user_id', userId).neq('archived', true)
    .order('created_at', { ascending: true }).limit(300)
  const chat = (tc || []).map((d: any) => (d.content || '').trim()).filter(Boolean).join('\n').slice(0, 120000)
  if (!chat.trim()) return NextResponse.json({ rows: [], error: 'No WhatsApp chat found for this hospital yet.' })

  try {
    const resp = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: `You extract shift/case IN and OUT times from a team's WhatsApp chat.
Return ONLY a JSON array — no prose, no explanation, no code fences.
Each element must be: {"date":"","name":"","timeIn":"","timeOut":"","notes":""}

Rules:
- Read times written any way: "in at 0700 out 1530", "7:00-3:30", "clocked in 6:45", "out 16:00", "0730-1145".
- "date" = the date on the message (keep the format shown in the chat).
- "name" = the person the times belong to — the message sender, unless the message clearly names someone else.
- If only an IN or only an OUT time is present, fill that one and leave the other "".
- Put any extra context (case, role, location) in "notes".
- Skip messages that contain no in/out time. If none are found anywhere, return [].`,
      messages: [{ role: 'user', content: chat }],
    })
    let text = resp.content[0].type === 'text' ? resp.content[0].text : '[]'
    text = text.replace(/```json/gi, '').replace(/```/g, '').trim()
    // Be forgiving: grab the array if the model wrapped it in anything.
    const start = text.indexOf('['), end = text.lastIndexOf(']')
    if (start >= 0 && end > start) text = text.slice(start, end + 1)
    let rows: any[] = []
    try { rows = JSON.parse(text) } catch { rows = [] }
    if (!Array.isArray(rows)) rows = []
    return NextResponse.json({ rows })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Could not read the times.' }, { status: 500 })
  }
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const POST = audited('team-chat', handlePOST, 'view')
