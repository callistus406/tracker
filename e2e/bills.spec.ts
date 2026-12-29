import { expect, test } from '@playwright/test'
import { stored } from './helpers'

const expenses = (page: import('@playwright/test').Page) =>
  page.evaluate(() => ((JSON.parse(localStorage.getItem('tt-data-v1') ?? '{}').expenses ?? []) as { _id: string; amount: number; category: string }[]))

test('marking a bill paid logs the expense, and undo takes it back', async ({ page }) => {
  await page.goto('/life/?tab=dates')
  await page.getByLabel('What').fill('Rent')
  await page.getByLabel('Kind').selectOption('bill')
  await page.getByRole('spinbutton', { name: 'Day' }).fill(String(new Date().getDate()))
  await page.getByLabel('Every month, not every year').check()
  await page.getByLabel(/Amount/).fill('1200')
  await expect(page.getByLabel('Log it as an expense')).toHaveValue('paid')
  await page.getByRole('button', { name: 'Add', exact: true }).click()

  await expect(page.getByText('Due today')).toBeVisible()
  expect(await expenses(page)).toEqual([])
  await page.getByRole('button', { name: 'Mark paid' }).click()
  await expect(page.getByText(/Paid ·/)).toBeVisible()
  await expect.poll(async () => (await expenses(page)).length).toBe(1)
  expect((await expenses(page))[0]).toMatchObject({ amount: 1200, category: 'bills' })
  expect((await stored(page)).daily.find((t) => t.title === 'Rent')?.status).toBe('completed')

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await expenses(page)).length).toBe(0)
  await expect(page.getByText('Due today')).toBeVisible()
})
