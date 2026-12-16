// ABOUTME: Two fingers on the map of a phone, in a real browser: they zoom it and carry it, the one left pans it,
// ABOUTME: and they zoom it under a drawing tool without drawing. Zooming out stops at the whole map.

import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { firstDungeonSlug } from './fixtures'

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })

type Spot = { x: number; y: number }

/**
 * Fingers, driven as the browser receives them: Playwright's own touchscreen only taps. A finger is named by its
 * `id`. Chromium presses and moves the ones it is given, and lifts the ones a `touchEnd` names, or all of them
 * when it names none.
 */
type Finger = Spot & { id: number }
const fingers = (cdp: CDPSession) => {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  return {
    down: (...spots: Finger[]) => send('touchStart', spots),
    slide: async (from: Finger[], to: Spot[], steps = 8) => {
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', from.map(({ id, x, y }, n) => ({ id, x: x + ((to[n].x - x) * i) / steps, y: y + ((to[n].y - y) * i) / steps })))
      }
    },
    lift: (finger: Finger) => send('touchEnd', [finger]),
    /** Still first: Chromium takes a finger lifted on the move for a fling, and spends the next tap stopping it. */
    up: async (page: Page) => {
      await page.waitForTimeout(200)
      await send('touchEnd', [])
    },
  }
}

const showMap = (page: Page) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).tap()

/** The map's image on screen: its left and top move with a pan, its width with a zoom. */
const mapBox = async (page: Page) => (await page.locator('[data-map-canvas]').boundingBox())!

/** What lies under `spot`, as a share of the map's width and height. */
const placeAt = async (page: Page, { x, y }: Spot) => {
  const box = await mapBox(page)
  return { x: (x - box.x) / box.width, y: (y - box.y) / box.height }
}

async function middleOf(page: Page): Promise<Spot> {
  const view = (await page.locator('[data-map-viewport]').boundingBox())!
  return { x: view.x + view.width / 2, y: view.y + view.height / 2 }
}

/** Two fingers side by side, `apart` px from each other around `middle`. */
const pair = ({ x, y }: Spot, apart: number): [Finger, Finger] => [
  { id: 0, x: x - apart / 2, y },
  { id: 1, x: x + apart / 2, y },
]

test('two fingers zoom the map and carry it, and the one left down goes on panning it', async ({ page }) => {
  const slug = await firstDungeonSlug(page)
  await page.goto(`./#/d/${slug}/codex`)
  await showMap(page)
  const zoomOut = page.getByTitle('Zoom out')
  await expect(zoomOut).toBeVisible()
  const touch = fingers(await page.context().newCDPSession(page))
  const middle = await middleOf(page)
  const whole = await mapBox(page)
  const place = await placeAt(page, middle)

  // Three times as far apart, and 40 px further down.
  const lower = { x: middle.x, y: middle.y + 40 }
  await touch.down(...pair(middle, 60))
  await touch.slide(pair(middle, 60), pair(lower, 180))
  await expect.poll(async () => (await mapBox(page)).width / whole.width).toBeCloseTo(3, 1)
  const carried = await placeAt(page, lower)
  expect(carried.x, 'what was between the fingers still is').toBeCloseTo(place.x, 2)
  expect(carried.y).toBeCloseTo(place.y, 2)

  // The first finger lifts, and the second goes on alone.
  const zoomed = await mapBox(page)
  const [lifted, left] = pair(lower, 180)
  await touch.lift(lifted)
  expect(await mapBox(page), 'a finger lifting moves nothing').toEqual(zoomed)
  await touch.slide([left], [{ x: left.x - 50, y: left.y }])
  await expect.poll(async () => Math.round((await mapBox(page)).x - zoomed.x)).toBe(-50)
  expect((await mapBox(page)).width).toBeCloseTo(zoomed.width, 3)
  await touch.up(page)

  // Fingers brought together stop at the whole map, and so does the button.
  await touch.down(...pair(middle, 200))
  await touch.slide(pair(middle, 200), pair(middle, 20))
  await touch.up(page)
  await expect.poll(async () => (await mapBox(page)).width).toBeCloseTo(whole.width, 1)
  await zoomOut.tap()
  await expect.poll(async () => (await mapBox(page)).width, 'zooming out comes no closer').toBeCloseTo(whole.width, 1)
  await page.getByTitle('Fit').tap()
  await expect.poll(() => mapBox(page)).toEqual(whole)

  // None of it was a tap on a mob, which would have brought its card over the map.
  await expect(page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' })).toHaveAttribute('aria-pressed', 'true')
})

test('two fingers zoom the map under a drawing tool without drawing, and one still draws', async ({ page }) => {
  const slug = await firstDungeonSlug(page)
  await page.goto(`./#/d/${slug}/route`)
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Mob & tools' }).tap()
  await page.getByRole('button', { name: 'Draw', exact: true }).tap()
  await showMap(page)
  const touch = fingers(await page.context().newCDPSession(page))
  const middle = await middleOf(page)
  const whole = await mapBox(page)
  const strokes = page.locator('[data-testid^="stroke-"]')
  const preview = page.getByTestId('preview-stroke-0')

  // The first finger has begun a stroke when the second one lands.
  const from = pair(middle, 60)
  const landed = { ...from[0], x: from[0].x - 30 }
  await touch.down(landed)
  await touch.slide([landed], [from[0]])
  await expect(preview).toHaveCount(1)
  await touch.down(...from)
  await expect(preview).toHaveCount(0)
  await touch.slide(from, pair(middle, 180))
  await expect.poll(async () => (await mapBox(page)).width / whole.width).toBeCloseTo(3, 1)
  await touch.up(page)
  await expect(strokes).toHaveCount(0)

  const one = { id: 0, ...middle }
  await touch.down(one)
  await touch.slide([one], [{ x: middle.x + 80, y: middle.y + 40 }])
  await touch.up(page)
  await expect(strokes).toHaveCount(1)
})
