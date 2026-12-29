import type { Page } from '@playwright/test'

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const daysFromNow = (n: number) => iso(new Date(Date.now() + n * 86_400_000))

type Stored = { date: string; title: string; status: string; carry?: boolean; movedFrom?: string; remindAt?: string; durationMin?: number }

/** What the app has saved on this device, read straight from storage. */
export const stored = (page: Page) =>
  page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tt-data-v1') ?? '{}')
    return { daily: (db.daily ?? []) as Stored[], weekly: (db.weekly ?? []) as { title: string; weekStartDate: string }[] }
  })

/** Quick add: type a line into the "New target title" box and press Enter. */
export async function quickAdd(page: Page, text: string) {
  await page.getByLabel('New target title').fill(text)
  await page.keyboard.press('Enter')
}

/** Stands in for the browser's speech recognition, which headless browsers cannot run. */
export const fakeSpeech = () => {
  const w = window as unknown as Record<string, unknown>
  w.SpeechRecognition = w.webkitSpeechRecognition = class {
    constructor() {
      w.__speech = this
    }
    start() {}
    stop() {
      ;(this as unknown as { onend?: () => void }).onend?.()
    }
  }
}
export const say = (page: Page, text: string) =>
  page.evaluate((t) => {
    const r = (window as unknown as { __speech: { onresult: (e: unknown) => void } }).__speech
    r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] })
  }, text)
