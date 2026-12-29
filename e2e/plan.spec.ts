import { expect, test } from '@playwright/test'
import { stored } from './helpers'

// A Monday far enough away not to depend on today's date.
const WEEK = '2027-03-01'
const plan = {
  week: WEEK,
  targets: [
    { title: 'Monday, Mar 1, 2027 — Read the filing', durationMin: 60, links: ['https://example.com/filing'], subtasks: ['Skim', 'Notes'] },
    { title: 'Wednesday, Mar 3, 2027 — Write it up' },
    'Review the week',
  ],
}

async function importAsWeekly(page: import('@playwright/test').Page) {
  await page.goto(`/weekly/?week=${WEEK}`)
  await page.getByRole('button', { name: 'Import JSON' }).click()
  await page.getByLabel('Plan (JSON)').fill(JSON.stringify(plan))
  const days = page.getByRole('checkbox').first()
  if (await days.isChecked()) await days.uncheck() // keep them weekly so the automatic move is what is tested
  await page.getByRole('button', { name: /^Import/ }).last().click()
}

test('a weekly plan that names days moves onto those days by itself, with Undo', async ({ page }) => {
  await importAsWeekly(page)
  await expect(page.getByText(/Moved 2 planned items to their days/)).toBeVisible()
  const db = await stored(page)
  expect(db.daily.map((t) => `${t.date}|${t.title}`).sort()).toEqual([
    '2027-03-01|Monday, Mar 1, 2027 — Read the filing',
    '2027-03-03|Wednesday, Mar 3, 2027 — Write it up',
  ])
  expect(db.daily.find((t) => t.durationMin)?.durationMin).toBe(60)
  expect(db.weekly.map((t) => t.title)).toEqual(['Review the week']) // the one without a day stays

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await stored(page)).daily.length).toBe(0)
  await page.reload()
  await page.waitForTimeout(1200) // long enough for an automatic move, which must not happen now
  expect((await stored(page)).daily.length).toBe(0)
})

test('the automatic move can be switched off in Settings', async ({ page }) => {
  await page.goto('/settings/')
  await page.locator('#planning input[type=checkbox]').uncheck()
  await importAsWeekly(page)
  await page.waitForTimeout(1200)
  const db = await stored(page)
  expect(db.daily.length).toBe(0)
  await page.goto(`/weekly/?week=${WEEK}`)
  await expect(page.getByRole('button', { name: 'Show 2 on their days' })).toBeVisible()
})
