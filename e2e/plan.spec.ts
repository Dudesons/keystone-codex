// ABOUTME: A dungeon's plan in the codex panel of the real build: no heading shown with nothing under it.
// ABOUTME: Altar of Fangs' plan is still the scaffold's two headings over help comments, in English and in French.

import { expect, test } from '@playwright/test'
import { emptyHeadings } from '../src/test/headings'

const SLUG = 'altar-of-fangs'

// The app picks its language from navigator.languages, which the context's locale sets.
for (const locale of ['en-US', 'fr-FR']) {
  test.describe(locale, () => {
    test.use({ locale })

    test("the codex panel shows no heading of the dungeon's plan with nothing under it", async ({ page }) => {
      await page.goto(`./#/d/${SLUG}/codex`)
      // The plan and the mob cards render together, so a card on screen means the plan is settled.
      await expect(page.locator('article').first()).toBeVisible()

      const plans = await page.locator('section.prose-codex').evaluateAll((sections) =>
        sections.map((section) => section.innerHTML),
      )
      expect(plans.flatMap(emptyHeadings)).toEqual([])
    })
  })
}
