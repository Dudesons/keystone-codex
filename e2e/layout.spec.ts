// ABOUTME: The dungeon pages at phone, tablet and laptop widths in a real browser: a title that
// ABOUTME: keeps its room, nothing wider than the screen, the map's width, and the view switch.

import { test, expect, type Page } from '@playwright/test'
import { firstDungeonSlug, roomCode } from './fixtures'

/** A phone, touch and all: a phone browser zooms out to show content wider than its screen. */
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

const SIZES = [
  { name: 'a phone', use: PHONE, map: { codex: 375, route: 375 } },
  { name: 'a portrait tablet', use: { viewport: { width: 768, height: 1024 } }, map: { codex: 768, route: 768 } },
  { name: 'a landscape tablet', use: { viewport: { width: 1024, height: 768 } }, map: { codex: 624, route: 624 } },
  { name: 'a laptop', use: { viewport: { width: 1280, height: 720 } }, map: { codex: 880, route: 520 } },
]

/**
 * The window's width and its content's. Content wider than the screen shows twice: in the
 * document's `scrollWidth`, and — on a phone, which zooms out to fit it — in `innerWidth` itself.
 */
const fits = (page: Page) =>
  page.evaluate(() => ({ window: window.innerWidth, content: document.documentElement.scrollWidth }))

/** The map's box, which a drawer laid over it leaves at its full width. */
const mapWidth = async (page: Page) =>
  Math.round((await page.locator('[data-map-viewport]').boundingBox())?.width ?? 0)

const titleWidth = async (page: Page) =>
  (await page.getByRole('heading', { level: 1 }).boundingBox())?.width ?? 0

for (const size of SIZES) {
  test.describe(`on ${size.name}`, () => {
    test.use(size.use)
    const width = size.use.viewport.width

    test('the briefing keeps its title and fits the screen', async ({ page }) => {
      const slug = await firstDungeonSlug(page)
      await page.goto(`./#/d/${slug}`)
      await expect.poll(() => titleWidth(page)).toBeGreaterThan(0)
      expect(await fits(page)).toEqual({ window: width, content: width })
    })

    for (const mode of ['codex', 'route'] as const) {
      test(`the ${mode} page keeps its title, fits the screen and gives the map its width`, async ({ page }) => {
        const slug = await firstDungeonSlug(page)
        await page.goto(`./#/d/${slug}/${mode}`)
        await expect.poll(() => mapWidth(page)).toBe(size.map[mode])
        expect(await titleWidth(page)).toBeGreaterThan(0)
        expect(await fits(page)).toEqual({ window: width, content: width })
      })
    }
  })
}

test.describe('reading on a phone', () => {
  test.use(PHONE)

  test('a mob tapped on the map brings the codex back, at its pack', async ({ page }) => {
    const slug = await firstDungeonSlug(page)
    await page.goto(`./#/d/${slug}/codex`)
    const show = page.getByRole('group', { name: 'Show' })
    await expect(show.getByRole('button', { name: 'Codex' })).toHaveAttribute('aria-pressed', 'true')

    await show.getByRole('button', { name: 'Map' }).tap()
    await expect(page.getByRole('heading', { name: 'BOSSES', exact: true })).toBeHidden()

    // The blip nearest the middle of the map: the first one in the document sits under a neighbouring
    // blip, which intercepts the touch. `tap` waits until the blip itself would receive the touch,
    // so a drawer left over the map fails here too.
    const nearestToCentre = await page.evaluate(() => {
      const box = document.querySelector('[data-map-viewport]')!.getBoundingClientRect()
      const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      const distance = (el: Element) => {
        const r = el.getBoundingClientRect()
        return Math.hypot(r.left + r.width / 2 - centre.x, r.top + r.height / 2 - centre.y)
      }
      const [nearest] = [...document.querySelectorAll('[data-clone]')].sort((a, b) => distance(a) - distance(b))
      return nearest.getAttribute('data-clone')!
    })
    await page.locator(`[data-clone="${nearestToCentre}"]`).tap()
    await expect(show.getByRole('button', { name: 'Codex' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('aside article[data-npc]').first()).toBeInViewport()
    // What a click changes: the pack's heading, which the codex's list does not have.
    await expect(page.getByRole('heading', { name: /^Pack \d+$/ })).toBeInViewport()
  })
})

test.describe('following a join link on a phone', () => {
  test.use(PHONE)

  test('a link followed while the map is in front shows the invitation, ready to type in', async ({ page }) => {
    const slug = await firstDungeonSlug(page)
    await page.goto(`./#/d/${slug}/route`)
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).tap()

    // Only the hash changes, as when a link is pasted into a tab already on this dungeon.
    await page.evaluate((hash) => {
      location.hash = hash
    }, `#/d/${slug}/route?room=${roomCode()}`)

    await expect(page.getByRole('dialog').getByLabel('Your name')).toBeFocused()
  })
})
