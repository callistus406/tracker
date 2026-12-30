import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { daysFromNow } from './helpers'

const debts = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('tt-data-v1') ?? '{}').debts ?? []) as { person: string; amount: number; payments?: { amount: number }[] }[])

async function add(page: Page, who: string, amount: string, opts: { note?: string; lent?: string; due?: string } = {}) {
  await page.getByLabel('Who', { exact: true }).fill(who)
  await page.getByLabel('Amount', { exact: true }).fill(amount)
  if (opts.note) await page.getByLabel(/What for/).fill(opts.note)
  if (opts.lent) await page.getByLabel(/^(Lent|Borrowed) on/).fill(opts.lent)
  if (opts.due) await page.getByLabel(/^Due/).fill(opts.due)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
}

test('track what people owe: add, part-pay, settle, edit, delete and undo', async ({ page }) => {
  await page.goto('/life/?tab=owed')
  await expect(page.getByText('No money is owed either way right now.')).toBeVisible()

  await add(page, 'Ada', '100', { note: 'Dinner', lent: daysFromNow(-10), due: daysFromNow(-3) })
  await add(page, 'Bo', '50')
  await expect(page.getByText('$150.00')).toBeVisible()
  await expect(page.getByText(/owed by 2 people/)).toBeVisible()
  await expect(page.getByText('1 late').first()).toBeVisible()
  await expect(page.getByText(/3 days late/)).toBeVisible()

  // a partial payment, and one that is more than what is left
  await page.getByRole('button', { name: /Record payment from Ada/ }).click()
  await page.getByLabel('Amount received from Ada').fill('500')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('p[role=alert]')).toContainText(/still owed/)
  await page.getByLabel('Amount received from Ada').fill('30')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/left of \$100\.00/)).toBeVisible()
  await expect(page.getByText('$120.00')).toBeVisible()
  await expect(page.getByText('1 payment received')).toBeVisible()

  // settling moves a debt to Settled, and Undo brings it back
  await page.getByRole('button', { name: /Paid in full by Bo/ }).click()
  await expect(page.getByText('Bo has paid in full')).toBeVisible()
  await expect(page.getByText('Settled (1)')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(page.getByText('Settled (1)')).toBeHidden()
  await expect(page.getByText('$120.00')).toBeVisible()

  // edit the amount
  await page.getByRole('button', { name: /Edit Ada’s debt/ }).click()
  await expect(page.getByLabel('Who', { exact: true })).toHaveValue('Ada')
  await page.getByLabel('Amount', { exact: true }).fill('130')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('$100.00').first()).toBeVisible() // 130 - 30 left

  // delete and undo
  await page.getByRole('button', { name: /Delete Bo’s debt/ }).click()
  await expect(page.getByText('Deleted Bo’s debt')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(page.getByRole('heading', { name: 'Bo' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ada' })).toBeVisible()
  const saved = await debts(page)
  expect(saved.map((d) => [d.person, d.amount, d.payments?.[0]?.amount])).toEqual(expect.arrayContaining([['Ada', 130, 30], ['Bo', 50, undefined]]))

  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
})

test('the same person added twice is grouped, and a bad amount is refused', async ({ page }) => {
  await page.goto('/life/?tab=owed')
  await add(page, 'Ada', '10')
  await add(page, ' ada ', '5')
  await expect(page.getByRole('heading', { name: 'Ada' })).toHaveCount(1)
  await expect(page.getByText('$15.00').first()).toBeVisible()
  await page.getByLabel('Who', { exact: true }).fill('Cy')
  await page.getByLabel('Amount', { exact: true }).fill('abc')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('p[role=alert]')).toContainText(/greater than 0/)
  expect((await debts(page)).length).toBe(2)
})

test('money you owe is tracked separately, with a net figure', async ({ page }) => {
  await page.goto('/life/?tab=owed')
  await add(page, 'Ada', '100')
  await expect(page.getByText('You don’t owe anyone anything right now.')).toBeVisible()

  await page.getByRole('button', { name: 'I owe', exact: true }).click()
  await expect(page.getByText('I owe someone')).toBeVisible()
  await expect(page.getByText('Nothing here yet.')).toBeVisible() // Ada's debt is on the other side
  await add(page, 'Landlord', '300', { note: 'Rent share', lent: daysFromNow(-10), due: daysFromNow(-2) })
  await expect(page.getByText('You owe Landlord $300.00')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Landlord' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ada' })).toHaveCount(0)
  await expect(page.getByText(/2 days late/)).toBeVisible()
  await expect(page.getByTestId('net')).toContainText('Net: you owe $200.00')

  // paying is worded for the person who owes
  await page.getByRole('button', { name: /I paid some to Landlord/ }).click()
  await page.getByLabel('Amount paid to Landlord').fill('100')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/left of \$300\.00/)).toBeVisible()
  await expect(page.getByText('1 payment paid')).toBeVisible()
  await expect(page.getByTestId('net')).toContainText('Net: you owe $100.00')

  await page.getByRole('button', { name: /I’ve paid it all to Landlord/ }).click()
  await expect(page.getByText('You’ve paid Landlord in full')).toBeVisible()
  await expect(page.getByText('Settled (1)')).toBeVisible()
  await expect(page.getByTestId('net')).toHaveCount(0) // nothing owed on that side any more

  // the other side is untouched
  await page.getByRole('button', { name: 'Owed to me', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Ada' })).toBeVisible()
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('tt-data-v1') ?? '{}').debts ?? []) as { person: string; owing?: boolean }[])
  expect(saved.map((d) => [d.person, d.owing ?? false]).sort()).toEqual([['Ada', false], ['Landlord', true]])

  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
})

