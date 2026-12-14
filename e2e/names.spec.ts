// ABOUTME: Dungeon names in a real browser: a French reader meets a dungeon by its French name on the home page, in its header and in search.
// ABOUTME: The header keeps the English name in sight beside the French one; an English reader sees one name.

import { expect, test } from '@playwright/test'

const SLUG = 'den-of-nalorakk'
/** Both from MDT's string table (`L["DenOfNalorakk"]`), through the extraction. */
const FRENCH = 'Antre de Nalorakk'
const ENGLISH = 'Den of Nalorakk'
/** Nalorakk, its last boss: a creature no other dungeon has, so the search has one hit. */
const NALORAKK = 246404

test.describe('a French reader', () => {
  // The app picks its language from navigator.languages, which the context's locale sets.
  test.use({ locale: 'fr-FR' })

  test('meets the dungeon by its French name from the home page to its header, with the English one beside it', async ({
    page,
  }) => {
    await page.goto('./')
    // The home card's link, which HashRouter renders as `#/d/<slug>`.
    const card = page.locator(`a[href="#/d/${SLUG}"]`).first()
    await expect(card.getByRole('heading', { name: FRENCH })).toBeVisible()

    await card.click()
    await expect(page.getByRole('heading', { name: FRENCH, level: 1 })).toBeVisible()
    // Laid out beside the title rather than merely present: a line squeezed to nothing by the
    // header's other controls would still be in the document.
    const english = page.locator('header [lang="en"]')
    await expect(english).toHaveText(ENGLISH)
    await expect(english).toBeVisible()
  })

  test('reads the dungeon’s French name on a search row', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}`)
    // Also the proof React is up: a shortcut pressed before its listener exists is lost.
    await expect(page.getByRole('heading', { name: FRENCH, level: 1 })).toBeVisible()

    await page.keyboard.press('Control+k')
    await page.getByRole('combobox').fill(String(NALORAKK))
    // The French index is built once at build time, dungeon names included.
    await expect(page.getByTestId(`hit-${NALORAKK}`)).toContainText(FRENCH)
  })
})

test('an English reader sees one name in the header', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}`)
  await expect(page.getByRole('heading', { name: ENGLISH, level: 1 })).toBeVisible()
  await expect(page.locator('header [lang="en"]')).toHaveCount(0)
})
