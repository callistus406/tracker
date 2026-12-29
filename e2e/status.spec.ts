import { expect, test } from '@playwright/test'
import { quickAdd } from './helpers'

test('a new user gets a checklist that ticks itself and can be hidden', async ({ page }) => {
  await page.goto('/')
  const card = page.getByRole('region', { name: /Get started/ })
  await expect(card).toContainText('0 of 6 done')
  await card.getByRole('link', { name: 'Add your first target' }).first().click()
  await expect(page).toHaveURL(/\/daily/)
  await quickAdd(page, 'First thing')
  await expect(page.getByText('First thing')).toBeVisible()

  await page.goto('/')
  await expect(card).toContainText('1 of 6 done')
  await expect(card.getByRole('link', { name: /Add your first target.*\(done\)/ })).toBeVisible()
  await card.getByRole('button', { name: 'Hide the getting started list' }).click()
  await expect(card).toBeHidden()
  await page.reload()
  await expect(page.getByRole('region', { name: /Get started/ })).toBeHidden()
})

test('a sync problem is shown with a way to retry, and silence returns when it works', async ({ page }) => {
  let calls = 0
  let healthy = false
  await page.route('**/api/sync/', (route) => {
    calls++
    return healthy
      ? route.fulfill({ json: { records: [] } })
      : route.fulfill({ status: 503, json: { error: 'The server has no database address set. Add MONGODB_URI to its environment and redeploy.' } })
  })
  await page.addInitScript(() => localStorage.setItem('tt-passcode', 'x'.repeat(14)))
  await page.goto('/daily/')
  const pill = page.getByRole('status').filter({ hasText: 'Sync problem' })
  await expect(pill).toBeVisible()
  const before = calls
  healthy = true
  await pill.getByRole('button', { name: 'Retry' }).click()
  await expect.poll(() => calls).toBeGreaterThan(before)
  await expect(pill).toBeHidden()
})

test('while offline, the number of changes saved only on this device is shown', async ({ page, context }) => {
  await page.route('**/api/sync/', (route) => route.fulfill({ json: { records: [] } }))
  await page.addInitScript(() => localStorage.setItem('tt-passcode', 'x'.repeat(14)))
  await page.goto('/daily/')
  await expect(page.getByLabel('New target title')).toBeVisible()
  await context.setOffline(true)
  await quickAdd(page, 'Written offline')
  await expect(page.getByRole('status').filter({ hasText: /Offline · 1 change saved on this device/ })).toBeVisible()
  await context.setOffline(false)
})
