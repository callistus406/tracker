// Optional: record the microphone and have the server transcribe it, instead of the browser's own recognition.
// Off unless the person turns it on in Settings, because the audio leaves the device for a third party.
import { authHeaders } from './sync'
import { audioExt, MAX_RECORD_MS } from './transcribe'

export const SERVER_KEY = 'tt-voice-server'
export const loadServer = (): boolean => {
  try {
    return localStorage.getItem(SERVER_KEY) === '1'
  } catch {
    return false
  }
}
export const saveServer = (on: boolean) => {
  try {
    if (on) localStorage.setItem(SERVER_KEY, '1')
    else localStorage.removeItem(SERVER_KEY)
  } catch {}
}

export const recorderSupported = () => typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** Whether the server has a transcription key. False when not connected or not reachable. */
export async function serverTranscriptionReady(): Promise<boolean> {
  const headers = authHeaders()
  if (!headers) return false
  try {
    const res = await fetch('/api/transcribe/', { headers })
    return res.ok && (await res.json()).enabled === true
  } catch {
    return false
  }
}

async function upload(blob: Blob, lang: string): Promise<string> {
  const headers = authHeaders()
  if (!headers) throw new Error('Connect sync first in Settings: the passcode keeps others from using your transcription.')
  const res = await fetch(`/api/transcribe/${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': blob.type },
    body: blob,
  }).catch(() => {
    throw new Error('Transcription needs a connection.')
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error ?? 'Could not transcribe that right now.')
  return typeof body?.text === 'string' ? body.text.trim() : ''
}

const pickType = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t))

/** Same shape as `listen()` in voice.ts: records until stopped, then delivers the transcript once. */
export function listenServer(
  onText: (text: string) => void,
  onError: (message: string) => void,
  done: () => void,
  onInterim?: (text: string) => void,
  lang = '',
): () => void {
  let cancelled = false
  let recorder: MediaRecorder | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const chunks: Blob[] = []

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      const release = () => stream.getTracks().forEach((t) => t.stop())
      if (cancelled) {
        release()
        return done()
      }
      const mimeType = pickType()
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onstop = async () => {
        clearTimeout(timer)
        release()
        const type = recorder?.mimeType || mimeType || 'audio/webm'
        if (!chunks.length || !audioExt(type)) {
          onInterim?.('')
          return done()
        }
        onInterim?.('Transcribing…')
        try {
          const text = await upload(new Blob(chunks, { type }), lang)
          if (text) onText(text)
          else onError('Did not hear anything. Try again.')
        } catch (e) {
          onError((e as Error).message)
        } finally {
          onInterim?.('')
          done()
        }
      }
      recorder.start()
      onInterim?.('Recording… tap again to transcribe')
      timer = setTimeout(() => recorder?.state === 'recording' && recorder.stop(), MAX_RECORD_MS)
    })
    .catch((e: Error) => {
      onError(e.name === 'NotAllowedError' ? 'Microphone access is blocked. Allow it in your browser settings.' : 'No microphone found.')
      done()
    })

  return () => {
    cancelled = true
    if (recorder?.state === 'recording') recorder.stop()
  }
}
