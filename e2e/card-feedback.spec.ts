// ABOUTME: The link from a mob's card to the tip form, on the production build: its address names the form, the dungeon and the mob.
// ABOUTME: The link is read and never followed: GitHub answers a reader with no session by its sign-in page.

import { expect, test, type Page } from '@playwright/test'

const SLUG = 'altar-of-fangs'
/** Ritual Chieftain, a written card. */
const CHIEFTAIN = 270306

/** The link of the mob's full card: the compact card of the same mob, in a list, has none. */
const proposal = (page: Page) => page.locator(`article[data-npc="${CHIEFTAIN}"] [data-card-feedback] a`).first()

const formOf = async (page: Page) => new URL((await proposal(page).getAttribute('href'))!)

test('a mob’s card links to the tip form, filled for that mob', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}/codex/mob/${CHIEFTAIN}`)
  await expect(proposal(page)).toHaveText('Propose a tip or a correction')
  await expect(proposal(page)).toHaveAttribute('target', '_blank')

  const url = await formOf(page)
  expect(`${url.origin}${url.pathname}`).toBe('https://github.com/Dudesons/keystone-codex/issues/new')
  expect(url.searchParams.get('template')).toBe('tip.yml')
  expect(url.searchParams.get('dungeon')).toBe('Altar of Fangs (altar-of-fangs)')
  expect(url.searchParams.get('mob')).toBe('Ritual Chieftain (270306)')
})

test.describe('a French reader', () => {
  // The app picks its language from navigator.languages, which the context's locale sets.
  test.use({ locale: 'fr-FR' })

  test('sends the names they see, with the slug and the id that do not change', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/codex/mob/${CHIEFTAIN}`)
    await expect(proposal(page)).toHaveText('Proposer une astuce ou une correction')

    const url = await formOf(page)
    expect(url.searchParams.get('dungeon')).toBe('Autel des crochets (altar-of-fangs)')
    expect(url.searchParams.get('mob')).toBe('Chef du rituel (270306)')
  })
})
