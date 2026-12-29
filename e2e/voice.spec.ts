import { expect, test } from '@playwright/test'
import { daysFromNow, fakeSpeech, say, stored } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(fakeSpeech)
})

test('a spoken command is shown for checking, can be corrected, then does what it says', async ({ page }) => {
  await page.goto('/daily/')
  await page.getByRole('button', { name: 'Voice command' }).click()
  await say(page, 'add task call mom tomorrow at 5pm')

  const words = page.getByLabel('Did I hear that right?')
  await expect(words).toHaveValue('add task call mom tomorrow at 5pm')
  await expect(page.getByText(/Add target “call mom”/)).toBeVisible()
  expect((await stored(page)).daily).toHaveLength(0) // nothing happens until it is confirmed

  await words.fill('add task call mum tomorrow at 5pm')
  await page.getByRole('button', { name: 'Do it' }).click()
  await expect.poll(async () => (await stored(page)).daily.length).toBe(1)
  expect((await stored(page)).daily[0]).toMatchObject({ title: 'call mum', date: daysFromNow(1), remindAt: '17:00' })
})

test('an empty command cannot be run', async ({ page }) => {
  await page.goto('/daily/')
  await page.getByRole('button', { name: 'Voice command' }).click()
  await say(page, 'add task')
  await expect(page.getByRole('button', { name: 'Do it' })).toBeDisabled()
})
