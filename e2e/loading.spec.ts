// ABOUTME: Loading in a real browser: the home page fetches no dungeon, a dungeon its own bundles; a lost chunk offers a reload, the search's in its palette.
// ABOUTME: Runs on the production build under the deployed sub-path, where chunk names and relative paths are real.

import { expect, test, type Page } from '@playwright/test'

const SLUG = 'altar-of-fangs'
const NAME = 'Altar of Fangs'
/** The same dungeon, as MDT's French string table names it. */
const FRENCH_NAME = 'Autel des crochets'
const BASE_CHUNK = `/assets/codex-base-${SLUG}-`
const FRENCH_CHUNK = `/assets/codex-locale-fr-${SLUG}-`
/** Rav'i, the first boss. Its French card opens with this sentence (`content/altar-of-fangs/259445-ravi.fr.md`). */
const RAVI = 259445
const FRENCH_CARD_TEXT = "Le combat est une boucle d'alimentation"

/** Every URL the page requests from here on. */
function requests(page: Page): string[] {
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  return urls
}

test('the home page fetches no dungeon; pointing at a card starts its dungeon', async ({ page }) => {
  const urls = requests(page)
  await page.goto('./')
  // The home card's link, which HashRouter renders as `#/d/<slug>`.
  const card = page.locator(`a[href="#/d/${SLUG}"]`).first()
  await expect(card).toBeVisible()
  expect(urls.filter((url) => url.includes('/assets/codex-'))).toEqual([])

  await card.hover()
  await expect.poll(() => urls.some((url) => url.includes(BASE_CHUNK))).toBe(true)

  await card.click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
  expect(urls.some((url) => url.includes(FRENCH_CHUNK))).toBe(false)
})

test.describe('a French reader', () => {
  // The app picks its language from navigator.languages, which the context's locale sets.
  test.use({ locale: 'fr-FR' })

  test('fetches the dungeon’s base and its French bundle', async ({ page }) => {
    const urls = requests(page)
    await page.goto(`./#/d/${SLUG}`)
    await expect(page.getByRole('heading', { name: FRENCH_NAME, level: 1 })).toBeVisible()
    expect(urls.some((url) => url.includes(BASE_CHUNK))).toBe(true)
    expect(urls.some((url) => url.includes(FRENCH_CHUNK))).toBe(true)
  })
})

test('switching to French on a dungeon page fetches its French bundle and shows the French card', async ({ page }) => {
  const urls = requests(page)
  await page.goto(`./#/d/${SLUG}/codex/mob/${RAVI}`)
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
  expect(urls.some((url) => url.includes(FRENCH_CHUNK))).toBe(false)

  await page.getByRole('button', { name: 'FR', exact: true }).click()

  // The sentence comes from the `.fr.md` card, not from the interface dictionary: only the
  // French bundle can put it on the page.
  await expect(page.getByText(FRENCH_CARD_TEXT)).toBeVisible()
  expect(urls.some((url) => url.includes(FRENCH_CHUNK))).toBe(true)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a dungeon chunk gone after a deploy offers a reload, and the reload brings the page back', async ({ page }) => {
  // GitHub Pages answers 404 for a content-hashed file a newer deploy replaced.
  const gone = `**/assets/codex-base-${SLUG}-*.js`
  await page.route(gone, (route) => route.fulfill({ status: 404, body: 'Not Found' }))
  await page.goto(`./#/d/${SLUG}`)
  await expect(page.getByRole('alert')).toContainText('A new version may have been published')

  await page.unroute(gone)
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
})

test('the dungeon page’s own code gone after a deploy offers a reload, and the reload brings the page back', async ({ page }) => {
  // The page's code is a chunk of its own, behind `lazy()`, and a deploy replaces it like any other.
  const gone = '**/assets/DungeonPage-*.js'
  await page.route(gone, (route) => route.fulfill({ status: 404, body: 'Not Found' }))
  await page.goto(`./#/d/${SLUG}/codex`)
  await expect(page.getByRole('alert')).toContainText('A new version may have been published')

  await page.unroute(gone)
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
})

test('a search index gone after a deploy offers a reload inside the palette, and leaves the page behind it', async ({ page }) => {
  const gone = '**/assets/codex-search-en-*.js'
  await page.route(gone, (route) => route.fulfill({ status: 404, body: 'Not Found' }))
  // The codex page, which holds the route and any collaborative session: a search that fails must
  // not take it down with it.
  await page.goto(`./#/d/${SLUG}/codex`)
  const heading = page.getByRole('heading', { name: NAME, level: 1 })
  // Also the proof React is up: a shortcut pressed before its listener exists is lost.
  await expect(heading).toBeVisible()

  await page.keyboard.press('Control+k')
  const box = page.getByRole('combobox', { name: 'Search mobs and spells' })
  await box.fill(String(RAVI))
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Search could not load')
  await expect(box).toBeVisible()
  // Still mounted behind the palette, rather than replaced by a page-wide failure.
  await expect(heading).toBeVisible()

  await page.unroute(gone)
  await Promise.all([page.waitForEvent('load'), alert.getByRole('button', { name: 'Reload' }).click()])
  await expect(heading).toBeVisible()
  await page.keyboard.press('Control+k')
  await box.fill(String(RAVI))
  await expect(page.getByTestId(`hit-${RAVI}`)).toBeVisible()
})
