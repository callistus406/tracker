import { expect, test } from '@playwright/test'
import { quickAdd, stored } from './helpers'

test('a replaced edit is announced, listed in Settings, and can be restored', async ({ page }) => {
  // Stand in for the server: it answers with a newer, different copy of whatever target it was sent.
  let answered = false
  await page.route('**/api/sync/', async (route) => {
    if (answered) return route.fulfill({ json: { records: [] } })
    const sent = (route.request().postDataJSON() as { records: { kind: string; id: string; updatedAt: string; data: Record<string, unknown> | null }[] }).records
    const theirs = sent
      .filter((r) => r.kind === 'daily' && r.data?.title === 'Buy milk')
      .map((r) => ({ ...r, updatedAt: new Date(Date.parse(r.updatedAt) + 60_000).toISOString(), data: { ...r.data, title: 'Buy oat milk', updatedAt: new Date(Date.parse(r.updatedAt) + 60_000).toISOString() } }))
    answered = theirs.length > 0
    await route.fulfill({ json: { records: theirs } })
  })

  await page.goto('/daily/')
  await quickAdd(page, 'Buy milk')
  await expect(page.getByText('Buy milk')).toBeVisible()
  await page.evaluate(() => localStorage.setItem('tt-passcode', 'test-passcode'))
  await page.reload()

  await expect(page.getByText(/Another device changed “Buy milk”/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Buy oat milk')).toBeVisible()

  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page.getByRole('heading', { name: 'Replaced edits' })).toBeVisible()
  await page.getByRole('button', { name: /Restore Buy milk/ }).click()
  await expect(page.getByRole('heading', { name: 'Replaced edits' })).toBeHidden()
  await expect.poll(async () => (await stored(page)).daily.map((t) => t.title)).toEqual(['Buy milk'])
})
