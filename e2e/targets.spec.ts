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

test('a target can be moved back a day and stays there', async ({ page }) => {
  await page.goto('/daily/')
  await quickAdd(page, 'Back it goes')
  await expect(page.getByText('Back it goes')).toBeVisible()
  await page.getByRole('button', { name: 'Actions for Back it goes' }).click()
  await page.getByRole('menuitem', { name: 'Move to yesterday' }).click()
  await expect(page.getByText(/won’t carry over again/)).toBeVisible()
  await expect(page.getByText('Back it goes')).toBeHidden()

  await page.reload() // carry-over runs on load: an open target left carrying would come straight back
  await expect(page.getByText('Back it goes')).toBeHidden()
  const t = (await stored(page)).daily.find((x) => x.title === 'Back it goes')!
  expect(t.date).toBe(daysFromNow(-1))
  expect(t.carry).toBeFalsy()

  await page.goto(`/daily/?date=${daysFromNow(-1)}`)
  await expect(page.getByText('Back it goes')).toBeVisible()
})

test('a finished target moves back without losing its status or carry setting', async ({ page }) => {
  await page.goto('/daily/')
  await quickAdd(page, 'Already done')
  await page.getByRole('button', { name: 'Mark "Already done" as completed' }).click()
  await page.getByRole('button', { name: 'Actions for Already done' }).click()
  await page.getByRole('menuitem', { name: 'Move to yesterday' }).click()
  await expect(page.getByText('Moved to', { exact: false })).toBeVisible()
  const t = (await stored(page)).daily.find((x) => x.title === 'Already done')!
  expect(t).toMatchObject({ date: daysFromNow(-1), status: 'completed', carry: true })
})

test('the weekly page offers last week', async ({ page }) => {
  await page.goto('/weekly/')
  await quickAdd(page, 'Weekly thing')
  await page.getByRole('button', { name: 'Actions for Weekly thing' }).click()
  await page.getByRole('menuitem', { name: 'Move to last week' }).click()
  await expect(page.getByText('Weekly thing')).toBeHidden()
  await page.reload()
  await expect(page.getByText('Weekly thing')).toBeHidden() // did not carry back to this week
  expect((await stored(page)).weekly.find((x) => x.title === 'Weekly thing')).toBeTruthy()
})
