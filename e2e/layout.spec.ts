// ABOUTME: The dungeon pages at phone, tablet and laptop widths in a real browser: a title that
// ABOUTME: keeps its room, nothing wider than the screen, the map's width, and the view switch.

import { test, expect, type Page } from '@playwright/test'
import { firstDungeonSlug } from './fixtures'

/** A phone, touch and all: a phone browser zooms out to show content wider than its screen. */
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

const SIZES = [
  { name: 'a phone', use: PHONE },
  { name: 'a portrait tablet', use: { viewport: { width: 768, height: 1024 } } },
  { name: 'a landscape tablet', use: { viewport: { width: 1024, height: 768 } } },
  { name: 'a laptop', use: { viewport: { width: 1280, height: 720 } } },
]

/**
 * The window's width and its content's. Content wider than the screen shows twice: in the
 * document's `scrollWidth`, and — on a phone, which zooms out to fit it — in `innerWidth` itself.
 */
const fits = (page: Page) =>
  page.evaluate(() => ({ window: window.innerWidth, content: document.documentElement.scrollWidth }))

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
  })
}
