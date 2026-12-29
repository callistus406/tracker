import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Every screen, light and dark. New violations fail the build.
const PAGES = ['', 'daily', 'weekly', 'expenses', 'history', 'search', 'review', 'recurring', 'settings', 'progress', 'year', 'more', 'learn', 'life', 'assistant', 'sharing', 'lists']

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme })
    for (const p of PAGES) {
      test(`/${p}`, async ({ page }) => {
        await page.goto(`/${p ? `${p}/` : ''}`)
        await page.waitForTimeout(500)
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
        expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
      })
    }
  })
}
