// ABOUTME: The page's head on the production build: what a chat's crawler reads without running code, the icons, and a title per page.
// ABOUTME: The suite's build is told the site's address, as a deploy is, so the preview image's absolute address is exercised.

import { expect, test, type Page } from '@playwright/test'
import { APP } from './urls'

const SLUG = 'altar-of-fangs'
/** Rav'i, the first boss. */
const RAVI = 259445

const content = (page: Page, selector: string) => page.locator(selector).getAttribute('content')

test.describe('to a reader that runs no code, as a chat’s crawler does', () => {
  test.use({ javaScriptEnabled: false })

  test('the page says what the site is', async ({ page }) => {
    await page.goto('./')
    expect(await content(page, 'meta[property="og:site_name"]')).toBe('Keystone Codex')
    expect(await content(page, 'meta[property="og:title"]')).toBe('Mythic+ dungeons: maps, mobs and routes')
    const description = await content(page, 'meta[name="description"]')
    expect(description).toContain('Mythic+ dungeon codex for World of Warcraft')
    expect(await content(page, 'meta[property="og:description"]')).toBe(description)
    expect(await content(page, 'meta[property="og:type"]')).toBe('website')
    expect(await content(page, 'meta[name="theme-color"]')).toBe('#e0b552')
    await expect(page).toHaveTitle('Keystone Codex')
  })

  test('the preview image has an absolute address, and answers there as a PNG', async ({ page }) => {
    await page.goto('./')
    expect(await content(page, 'meta[property="og:url"]')).toBe(APP)
    const image = await content(page, 'meta[property="og:image"]')
    expect(image).toBe(`${APP}icon.png`)
    expect(await content(page, 'meta[property="og:image:width"]')).toBe('512')
    expect(await content(page, 'meta[property="og:image:height"]')).toBe('512')

    const answer = await page.request.get(image!)
    expect(answer.status()).toBe(200)
    expect(answer.headers()['content-type']).toContain('image/png')
  })

  test('the tab’s icon and the touch icon both answer', async ({ page }) => {
    await page.goto('./')
    const fetched = async (selector: string) => {
      const href = await page.locator(selector).getAttribute('href')
      return page.request.get(new URL(href!, page.url()).href)
    }
    const icon = await fetched('link[rel="icon"]')
    expect(icon.status()).toBe(200)
    expect(icon.headers()['content-type']).toContain('image/svg+xml')
    const touch = await fetched('link[rel="apple-touch-icon"]')
    expect(touch.status()).toBe(200)
    expect(touch.headers()['content-type']).toContain('image/png')
  })
})

test('the tab’s title follows the reader from the home page to a dungeon, a mob’s card and a route', async ({
  page,
}) => {
  await page.goto('./')
  await expect(page).toHaveTitle('Keystone Codex')

  await page.locator(`a[href="#/d/${SLUG}"]`).first().click()
  await expect(page).toHaveTitle('Altar of Fangs · Overview — Keystone Codex')

  await page.goto(`./#/d/${SLUG}/codex/mob/${RAVI}`)
  // The mob's name carries an apostrophe, whichever one the data writes.
  await expect(page).toHaveTitle(/^Rav.i — Altar of Fangs · Codex — Keystone Codex$/)

  await page.goto(`./#/d/${SLUG}/route`)
  await expect(page).toHaveTitle('Altar of Fangs · Route — Keystone Codex')

  await page.goto(`./#/d/${SLUG}/route/briefing`)
  await expect(page).toHaveTitle('Altar of Fangs · Briefing — Keystone Codex')
})
