// ABOUTME: Map images in the real build: home cards drawn from card-sized images wide enough for the widest card,
// ABOUTME: and a dungeon without a map saying so on its card and its page without asking for any image of it.

import fs from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { requests } from './fixtures'

/** A dungeon's full map, as `build:maps` commits it under `public/maps/`. */
const FULL_MAP = /\/maps\/[^/]+\.webp$/

const cardImages = (page: Page) => page.locator('section[data-season] a[href*="#/d/"] img')

/** Waits until every image has loaded, bringing each into view: a card's image is lazy. */
async function loaded(images: Locator) {
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0))).toBeGreaterThan(0)
  }
}

/**
 * The preview season's dungeons that have no committed map, read when a test needs them: MDT's
 * development branch ships a dungeon's art after the dungeon itself, so the list moves.
 */
const previewWithoutMap = (): { id: string; slugs: string[] } => {
  const seasons = JSON.parse(fs.readFileSync('src/data/generated/seasons.json', 'utf8'))
  const preview = seasons.find((s: { status: string }) => s.status === 'preview')
  if (!preview) return { id: '', slugs: [] }
  return { id: preview.id, slugs: preview.dungeons.filter((slug: string) => !fs.existsSync(`public/maps/${slug}.webp`)) }
}

test('the home page draws every card from its card-sized image, and fetches no full map', async ({ page }) => {
  const urls = requests(page)
  await page.goto('./')
  const images = cardImages(page)
  await expect(images.first()).toBeVisible()
  await loaded(images)

  for (const image of await images.all()) {
    await expect(image).toHaveAttribute('src', /\.card-[^/]+\.webp$/)
  }
  expect(urls.filter((url) => FULL_MAP.test(url))).toEqual([])
})

test.describe('in a window just under 640 px, where the grid has one column and a card is widest', () => {
  test.use({ viewport: { width: 639, height: 800 } })

  test('a card’s image is at least as wide as the card shows it', async ({ page }) => {
    await page.goto('./')
    const images = cardImages(page)
    await loaded(images)

    // One column: the second card sits under the first rather than beside it.
    const [first, second] = [(await images.nth(0).boundingBox())!, (await images.nth(1).boundingBox())!]
    expect(second.x).toBe(first.x)
    expect(second.y).toBeGreaterThan(first.y)

    const natural = await images.first().evaluate((img: HTMLImageElement) => img.naturalWidth)
    expect(first.width).toBeLessThanOrEqual(natural)
  })
})

test('a dungeon without a map says so on its card and on its page, and asks for no image of it', async ({ page }) => {
  const { id, slugs } = previewWithoutMap()
  test.skip(slugs.length === 0, 'every preview dungeon has its map; MapImage.test.tsx keeps this case covered')
  const [slug] = slugs
  const urls = requests(page)

  await page.goto(`./#/?season=${id}`)
  const card = page.locator(`section[data-season="${id}"] a[href*="#/d/${slug}"]`)
  await expect(card.getByText('Map coming')).toBeVisible()

  await page.goto(`./#/d/${slug}/route`)
  await expect(page.locator('[data-map-canvas]').getByText('Map coming')).toBeVisible()

  expect(urls.filter((url) => url.includes(slug) && url.endsWith('.webp'))).toEqual([])
})
