import { NextRequest, NextResponse } from 'next/server'
import { getCaller, unauthorized } from '../../lib/auth'
import OpenAI from 'openai'
import { audited } from '../../lib/accessLog'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY!, timeout: 60_000, maxRetries: 1 })

async function handlePOST(req: NextRequest) {
  // Signed-in users only (each call costs money).
  if (!(await getCaller(req))) return unauthorized()
  const formData = await req.formData()
  const audioFile = formData.get('audio') as File

  if (!audioFile) {
    return NextResponse.json({ error: 'No audio file' }, { status: 400 })
  }

  try {
    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: 'whisper-1',
      language: 'en',
    })

    return NextResponse.json({ text: transcription.text })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Transcription failed' }, { status: 500 })
  }
}

// Every request here goes into the access record (app/lib/accessLog.ts).
export const POST = audited('voice', handlePOST, 'view')
