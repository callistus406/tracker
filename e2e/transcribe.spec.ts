import { expect, test } from '@playwright/test'

/** A microphone and recorder that produce a few bytes, since headless browsers have neither. */
const fakeRecorder = () => {
  const w = window as unknown as Record<string, unknown>
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, configurable: true })
  w.MediaRecorder = class {
    static isTypeSupported = () => true
    state = 'inactive'
    mimeType = 'audio/webm'
    ondataavailable: ((e: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }) })
      this.onstop?.()
    }
  }
}

test('server transcription: off until turned on, then a recording becomes text', async ({ page }) => {
  await page.addInitScript(fakeRecorder)
  await page.addInitScript(() => localStorage.setItem('tt-passcode', 'test-passcode'))
  const sent: { type: string | undefined; url: string }[] = []
  await page.route('**/api/transcribe/**', async (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: { enabled: true } })
    sent.push({ type: req.headers()['content-type'], url: req.url() })
    await route.fulfill({ json: { text: 'call mum comma then gym' } })
  })

  await page.goto('/settings/')
  const box = page.getByLabel(/Use more accurate transcription/)
  await expect(box).not.toBeChecked()
  await expect(page.getByText(/sends that audio to your server and on to OpenAI/)).toBeVisible()
  await box.click()
  await expect(box).toBeChecked()

  const area = page.getByLabel('Try voice input')
  await page.getByRole('button', { name: 'Try the microphone' }).click()
  await expect(page.getByText(/Recording… tap again to transcribe/)).toBeVisible()
  await page.getByRole('button', { name: 'Stop listening' }).click()
  await expect(area).toHaveValue('call mum, then gym') // spoken punctuation still applies
  expect(sent).toHaveLength(1)
  expect(sent[0].type).toBe('audio/webm')
  await page.reload()
  await expect(page.getByLabel(/Use more accurate transcription/)).toBeChecked() // remembered
})

test('it refuses to turn on when the server has no key', async ({ page }) => {
  await page.addInitScript(fakeRecorder)
  await page.addInitScript(() => localStorage.setItem('tt-passcode', 'test-passcode'))
  await page.route('**/api/transcribe/**', (route) => route.fulfill({ json: { enabled: false } }))
  await page.goto('/settings/')
  const box = page.getByLabel(/Use more accurate transcription/)
  await box.click()
  await expect(page.getByText(/OPENAI_API_KEY/)).toBeVisible()
  await expect(box).not.toBeChecked()
})
