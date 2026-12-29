import { fail, passcodeError } from '@/lib/server/auth'
import { allow } from '@/lib/server/rateLimit'
import { audioExt, DEFAULT_TRANSCRIBE_MODEL, languageField, MAX_AUDIO_BYTES } from '@/lib/transcribe'

const HOUR = 3_600_000
// Each clip costs money on your account; this stops a loop or a leaked passcode from running up a bill.
const limit = () => Math.max(1, Number(process.env.TRANSCRIBE_HOURLY_LIMIT) || 60)

const configured = () => !!process.env.OPENAI_API_KEY

/** `{enabled}`: whether this server has a key, so Settings can say how to set it up. Needs the passcode like everything else. */
export async function GET(req: Request) {
  const denied = passcodeError(req)
  return denied ?? Response.json({ enabled: configured() })
}

/**
 * The body is the recorded audio itself; `?lang=en-GB` is an optional hint. Returns `{text}`.
 * The server adds the key; the browser never sees it. Nothing is stored here.
 */
export async function POST(req: Request) {
  const denied = passcodeError(req)
  if (denied) return denied
  if (!configured()) return fail(503, 'Server transcription is not set up.')
  const ext = audioExt(req.headers.get('content-type'))
  if (!ext) return fail(415, 'That is not audio this server can read.')
  const declared = Number(req.headers.get('content-length'))
  if (declared > MAX_AUDIO_BYTES) return fail(413, 'That recording is too long.')
  if (!allow('transcribe', limit(), HOUR)) return fail(429, 'That is a lot of recordings in an hour. Try again a little later.')

  const audio = await req.arrayBuffer()
  if (audio.byteLength === 0) return fail(400, 'The recording was empty.')
  if (audio.byteLength > MAX_AUDIO_BYTES) return fail(413, 'That recording is too long.')

  const model = process.env.TRANSCRIBE_MODEL || DEFAULT_TRANSCRIBE_MODEL
  const form = new FormData()
  form.append('file', new Blob([audio], { type: req.headers.get('content-type') ?? 'audio/webm' }), `voice.${ext}`)
  form.append('model', model)
  const lang = languageField(model, new URL(req.url).searchParams.get('lang'))
  if (lang) form.append(lang[0], lang[1])

  try {
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) {
      // The provider's message can mention the account or key, so it stays in the server log.
      console.error('Transcription request failed', res.status, (await res.text()).slice(0, 300))
      return fail(502, 'Could not transcribe that right now.')
    }
    const data = (await res.json()) as { text?: unknown }
    return typeof data.text === 'string' ? Response.json({ text: data.text.trim() }) : fail(502, 'Could not transcribe that right now.')
  } catch (e) {
    console.error('Transcription request failed', e)
    return fail(502, 'Could not transcribe that right now.')
  }
}
