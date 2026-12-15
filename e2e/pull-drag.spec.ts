// ABOUTME: A pull's number dragged onto another pull on the map, in a real browser: merged with a mouse, and with a
// ABOUTME: finger that holds it first, or opens the mob's card if it lifts in place. A drop on a panel merges nothing.

import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { newParticipant } from './fixtures'
import { EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rows } from './pulls'

const DESKTOP = { width: 1280, height: 720 }
/** The route panel is a drawer over the map there. */
const TABLET = { width: 768, height: 1024 }
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

type Spot = { x: number; y: number }

/** Where pull `pull`'s number is drawn, on screen. */
async function numberOf(page: Page, pull: number): Promise<Spot> {
  const box = (await page.locator(`[data-map-canvas] [data-pull-number="${pull}"] circle`).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The mob a tap at `spot` would reach, by its clone key. */
const mobAt = (page: Page, spot: Spot) =>
  page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-clone]')?.getAttribute('data-clone') ?? null, spot)

/** A number that covers a mob, by its pull. What lies beneath it is what a plain press there must reach. */
async function numberOverMob(page: Page) {
  for (let pull = 0; pull < PULLS; pull++) {
    const spot = await numberOf(page, pull)
    if (await mobAt(page, spot)) return { pull, spot }
  }
  throw new Error('no number of the route covers a mob')
}

/** Each row's mobs, without its forces: those read as a running total, which a merge above changes. */
const mobsOf = async (page: Page) => (await pullsAsRead(page)).map(({ mobs }) => mobs)

const carried = (page: Page) => page.getByTestId('carried-pull')
const currentRow = (page: Page) =>
  rows(page).evaluateAll((items) => items.findIndex((li) => li.getAttribute('aria-current') === 'true'))

/** Reads the MDT string this page copies in another browser, and expects the same pulls there. */
async function expectExported(page: Page) {
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const context = await newParticipant(page.context().browser()!, DESKTOP)
  const reader = await context.newPage()
  await reader.goto(`./#/d/${SLUG}/route`)
  await importString(reader, exported)
  await expect(rows(reader)).toHaveCount(await rows(page).count())
  expect(await pullsAsRead(reader)).toEqual(await pullsAsRead(page))
  await context.close()
}

test.describe('with a mouse', () => {
  test.use({ viewport: DESKTOP })

  test('a number dragged onto another pull’s merges the two, and a plain click on it still reaches the mob', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const before = await mobsOf(page)

    // A plain click reaches the mob under a number, and takes its pack off the pull it is on, then back.
    const { pull, spot } = await numberOverMob(page)
    await rows(page).nth(pull).locator(':scope > div').first().click()
    await page.mouse.click(spot.x, spot.y)
    await expect.poll(() => mobsOf(page)).not.toEqual(before)
    await page.mouse.click(spot.x, spot.y)
    await expect.poll(() => mobsOf(page)).toEqual(before)

    const united = (await forcesOf(page, 1)) + (await forcesOf(page, 4))

    const from = await numberOf(page, 1)
    const into = await numberOf(page, 4)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(into.x, into.y, { steps: 8 })
    await expect(carried(page)).toContainText('Merge into pull 5')
    // Back over its own place, then out again: nothing is lost on the way.
    await page.mouse.move(from.x, from.y, { steps: 4 })
    await expect(carried(page)).toContainText('Pull 2')
    await page.mouse.move(into.x, into.y, { steps: 4 })
    await expect(carried(page)).toContainText('Merge into pull 5')
    await page.mouse.up()

    await expect(rows(page)).toHaveCount(PULLS - 1)
    await expect(carried(page)).toHaveCount(0)
    expect(await currentRow(page)).toBe(3)
    expect(await forcesOf(page, 3)).toBe(united)
    const after = await mobsOf(page)
    expect([...after.slice(0, 3), ...after.slice(4)]).toEqual([before[0], before[2], before[3], ...before.slice(5)])
    await expectExported(page)
  })
})

test.describe('on a portrait tablet', () => {
  test.use({ viewport: TABLET })

  /** Whether the map is what lies at `spot`, rather than a panel over it. */
  const mapShows = (page: Page, spot: Spot) =>
    page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[data-map-viewport]')), spot)

  /** A number the map shows and one the panel covers, which the map's own box holds all the same. */
  async function shownAndCovered(page: Page) {
    const map = (await page.locator('[data-map-viewport]').boundingBox())!
    let shown: { pull: number; spot: Spot } | undefined
    let covered: { pull: number; spot: Spot } | undefined
    for (let pull = 0; pull < PULLS; pull++) {
      const spot = await numberOf(page, pull)
      const { x, y } = spot
      if (x < map.x || y < map.y || x > map.x + map.width || y > map.y + map.height) continue
      if (await mapShows(page, spot)) shown ??= { pull, spot }
      else covered ??= { pull, spot }
    }
    if (!shown) throw new Error('the map shows no number of the route')
    if (!covered) throw new Error('the panel covers no number of the route')
    return { shown, covered }
  }

  test('a number dropped on the panel over the map merges nothing', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const before = await pullsAsRead(page)

    const { shown, covered } = await shownAndCovered(page)
    await page.mouse.move(shown.spot.x, shown.spot.y)
    await page.mouse.down()
    await page.mouse.move(covered.spot.x, covered.spot.y, { steps: 8 })
    // Its whole text, so not "Merge into pull N". Soft: a wrong one must not hide what the release does.
    await expect.soft(carried(page).locator('div')).toHaveText(`Pull ${shown.pull + 1}`)
    await page.mouse.up()

    await expect(carried(page)).toHaveCount(0)
    expect.soft(await rows(page).count()).toBe(PULLS)
    expect(await pullsAsRead(page)).toEqual(before)
  })
})

test.describe('on a phone', () => {
  test.use(PHONE)

  /** One finger, driven as the browser receives it. Playwright's own touchscreen only taps. */
  const finger = (cdp: CDPSession) => ({
    down: ({ x, y }: Spot) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
    slide: async (a: Spot, b: Spot, steps = 8) => {
      for (let i = 1; i <= steps; i++) {
        const at = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] })
      }
    },
    up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  })

  test('a number held then dragged merges, and one held and let go, or swiped at once, changes no pull', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const before = await pullsAsRead(page)
    const show = page.getByRole('group', { name: 'Show' })
    await show.getByRole('button', { name: 'Map' }).tap()
    const touch = finger(await page.context().newCDPSession(page))

    // Let go in place, over a mob: the long press is the mob's, and its card comes over the whole map.
    const { pull, spot } = await numberOverMob(page)
    await page.evaluate(() => {
      const { dataset } = document.documentElement
      dataset.clicked = 'nothing'
      document.addEventListener('click', (e) => (dataset.clicked = (e.target as Element).outerHTML), { capture: true, once: true })
    })
    await touch.down(spot)
    await expect(carried(page)).toContainText(`Pull ${pull + 1}`)
    await expect(page.getByTestId('mob-panel')).toBeHidden()
    await touch.up()
    await expect(page.getByTestId('mob-panel')).toBeVisible()
    await expect(carried(page)).toHaveCount(0)
    // A click would land on the panel now under the finger. It would follow the release within a few milliseconds.
    await page.waitForTimeout(200)
    expect(await page.evaluate(() => document.documentElement.dataset.clicked), 'what the release clicked').toBe('nothing')
    expect(await pullsAsRead(page)).toEqual(before)
    await show.getByRole('button', { name: 'Map' }).tap()

    const place = await numberOf(page, 1)
    await touch.down(place)
    await touch.slide(place, { x: place.x + 60, y: place.y + 40 })
    await touch.up()
    const panned = await numberOf(page, 1)
    expect(Math.hypot(panned.x - place.x, panned.y - place.y), 'a swipe from a number pans the map').toBeGreaterThan(40)
    expect(await pullsAsRead(page)).toEqual(before)

    const into = await numberOf(page, 4)
    await touch.down(panned)
    await expect(carried(page)).toContainText('Pull 2')
    await touch.slide(panned, into)
    await expect(carried(page)).toContainText('Merge into pull 5')
    // Still before it lifts: Chromium takes a finger lifted on the move for a fling, and spends the next tap stopping it.
    await page.waitForTimeout(200)
    await touch.up()
    await expect(rows(page)).toHaveCount(PULLS - 1)
    await show.getByRole('button', { name: 'Route' }).tap()
    expect(await currentRow(page)).toBe(3)
    await expectExported(page)
  })
})
