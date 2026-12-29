import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '@/app/api/transcribe/route'
import { resetLimits } from './server/rateLimit'
import { audioExt, baseLanguage, languageField, MAX_AUDIO_BYTES } from './transcribe'

describe('transcribe helpers', () => {
  it('maps content types to file extensions, ignoring codec parameters', () => {
    expect(audioExt('audio/webm;codecs=opus')).toBe('webm')
    expect(audioExt('audio/mp4')).toBe('mp4')
    expect(audioExt('text/html')).toBeNull()
    expect(audioExt(null)).toBeNull()
  })
  it('reduces a language tag to its base and drops anything else', () => {
    expect(baseLanguage('en-GB')).toBe('en')
    expect(baseLanguage('pt-BR')).toBe('pt')
    expect(baseLanguage('')).toBeNull()
    expect(baseLanguage('en; drop table')).toBeNull()
  })
  it('uses the list field for the newer model and the single field for older ones', () => {
    expect(languageField('gpt-transcribe', 'fr-FR')).toEqual(['languages[]', 'fr'])
    expect(languageField('whisper-1', 'fr-FR')).toEqual(['language', 'fr'])
    expect(languageField('gpt-transcribe', null)).toBeNull()
  })
})

describe('/api/transcribe', () => {
  const PASS = 'a-long-test-passcode'
  const auth = { Authorization: `Bearer ${encodeURIComponent(PASS)}` }
  const post = (body: BodyInit | null, headers: Record<string, string> = {}, qs = '') =>
    POST(new Request(`http://x/api/transcribe/${qs}`, { method: 'POST', body, headers: { 'Content-Type': 'audio/webm', ...auth, ...headers } }))
  let fetchSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.stubEnv('APP_PASSCODE', PASS)
    vi.stubEnv('OPENAI_API_KEY', 'sk-test-not-real')
    fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy) // nothing here may reach a real provider
    resetLimits()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('needs the passcode', async () => {
    expect((await post(new Uint8Array(10), { Authorization: 'Bearer nope' })).status).toBe(401)
    expect((await GET(new Request('http://x/api/transcribe/'))).status).toBe(401)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
  it('says whether a key is set, without revealing it', async () => {
    const res = await GET(new Request('http://x/api/transcribe/', { headers: auth }))
    expect(await res.json()).toEqual({ enabled: true })
    vi.stubEnv('OPENAI_API_KEY', '')
    expect(await (await GET(new Request('http://x/api/transcribe/', { headers: auth }))).json()).toEqual({ enabled: false })
  })
  it('refuses when no key is set, non-audio, empty and oversized bodies, before calling out', async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    expect((await post(new Uint8Array(10))).status).toBe(503)
    vi.stubEnv('OPENAI_API_KEY', 'sk-test-not-real')
    expect((await post(new Uint8Array(10), { 'Content-Type': 'text/html' })).status).toBe(415)
    expect((await post(new Uint8Array(0))).status).toBe(400)
    expect((await post(new Uint8Array(MAX_AUDIO_BYTES + 1))).status).toBe(413)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
  it('limits how many clips an hour', async () => {
    vi.stubEnv('TRANSCRIBE_HOURLY_LIMIT', '2')
    fetchSpy.mockImplementation(async () => Response.json({ text: 'hi' }))
    expect((await post(new Uint8Array(10))).status).toBe(200)
    expect((await post(new Uint8Array(10))).status).toBe(200)
    expect((await post(new Uint8Array(10))).status).toBe(429)
  })
  it('forwards the audio with the key and language, and returns only the text', async () => {
    fetchSpy.mockResolvedValue(Response.json({ text: '  call mum  ', languages: [{ code: 'en' }] }))
    const res = await post(new Uint8Array([1, 2, 3]), {}, '?lang=en-GB')
    expect(await res.json()).toEqual({ text: 'call mum' })
    const [url, init] = fetchSpy.mock.calls[0] as [string, { headers: Record<string, string>; body: FormData }]
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions')
    expect(init.headers.Authorization).toBe('Bearer sk-test-not-real')
    expect(init.body.get('model')).toBe('gpt-transcribe')
    expect(init.body.get('languages[]')).toBe('en')
    expect((init.body.get('file') as File).name).toBe('voice.webm')
  })
  it('hides the provider’s error from the client', async () => {
    fetchSpy.mockResolvedValue(new Response('invalid api key sk-secret-detail', { status: 401 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await post(new Uint8Array(10))
    expect(res.status).toBe(502)
    expect(JSON.stringify(await res.json())).not.toMatch(/sk-|api key/i)
  })
})
