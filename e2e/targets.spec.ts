import { expect, test } from '@playwright/test'
import { daysFromNow, quickAdd, stored } from './helpers'

test('quick add reads the day, time and tag, and a target can be completed', async ({ page }) => {
  await page.goto('/daily/')
  await quickAdd(page, 'Gym tomorrow 6pm #health')
  await expect.poll(async () => (await stored(page)).daily.length).toBe(1)
  const [t] = (await stored(page)).daily
  expect(t).toMatchObject({ title: 'Gym', date: daysFromNow(1), remindAt: '18:00' })

  await quickAdd(page, 'Write report')
  await expect(page.getByText('Write report')).toBeVisible()
  await page.getByRole('button', { name: 'Mark "Write report" as completed' }).click()
  await expect(page.getByText('1 / 1 completed')).toBeVisible()
})

test('an unfinished target carries over to today, unless it opted out', async ({ page }) => {
  const yesterday = daysFromNow(-1)
  await page.goto(`/daily/?date=${yesterday}`)
  await quickAdd(page, 'Still open')
  await page.getByLabel('New target title').fill('Opted out')
  await page.getByLabel('Add with details').click()
  await page.getByRole('button', { name: /More options/ }).click()
  const box = page.getByLabel(/Carry over if unfinished/)
  await expect(box).toBeChecked() // on by default
  await box.uncheck()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await stored(page)).daily.length).toBe(2)

  await page.goto('/daily/')
  await expect(page.getByText('Still open')).toBeVisible()
  await expect(page.getByText(/moved from/)).toBeVisible()
  const byTitle = Object.fromEntries((await stored(page)).daily.map((t) => [t.title, t]))
  expect(byTitle['Still open'].date).toBe(daysFromNow(0))
  expect(byTitle['Opted out'].date).toBe(yesterday)
})
