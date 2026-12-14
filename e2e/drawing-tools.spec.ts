// ABOUTME: The line, the move and the clear between real browsers, and out through an MDT string.
// ABOUTME: Real pointer drags, because jsdom lays the map out at zero and models no pointer capture.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, firstDungeonSlug, newParticipant, openSession } from './fixtures'

/** A real MDT export carrying notes, strokes and arrows, on its own dungeon. */
const DRAWN = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-strokes.txt', 'utf8').trim()
const DRAWN_SLUG = 'murder-row'

const strokesOn = (page: Page) => page.locator('[data-testid^="stroke-"]')
const pinsOn = (page: Page) => page.locator('[data-testid^="note-pin-"]')

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

/** The MDT string the Copy button puts on the clipboard, once it has replaced whatever was there. */
async function copiedMdt(page: Page) {
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  // An MDT string starts with `!`; the share link `roomOf` copied earlier does not, and would stand
  // in for it if the write lagged.
  await expect
    .poll(async () => {
      const text = await page.evaluate(() => navigator.clipboard.readText())
      return text.startsWith('!') && !text.includes('?room=')
    })
    .toBe(true)
  return page.evaluate(() => navigator.clipboard.readText())
}

/** The first stroke's points, in map pixels, read off its own polyline: the last one in its group. */
async function pointsOf(page: Page) {
  const points = await page.locator('[data-testid="stroke-0"] > polyline:last-of-type').getAttribute('points')
  return points!
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number)
      return { x, y }
    })
}

test('a line drawn and moved in one browser reaches the other, and leaves in the MDT string', async ({ page, browser }) => {
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Liner')
  const room = await roomOf(page)
  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, slug, room, 'Watcher')

  await page.getByRole('button', { name: 'Line', exact: true }).click()
  const box = (await page.getByTestId('draw-surface').boundingBox())!
  const start = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 }
  const end = { x: start.x + 160, y: start.y + 60 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()

  await expect(strokesOn(watcher)).toHaveCount(1)
  const drawn = await pointsOf(page)
  expect(drawn).toHaveLength(2)
  await expect.poll(() => pointsOf(watcher)).toEqual(drawn)

  // Under Select the line is a handle. Grab it where nothing sits over it: a mob drawn on top would
  // take the press instead.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  const grip = await page.evaluate(
    ({ start, end }) => {
      for (let i = 1; i < 20; i += 1) {
        const x = start.x + ((end.x - start.x) * i) / 20
        const y = start.y + ((end.y - start.y) * i) / 20
        if (document.elementFromPoint(x, y)?.hasAttribute('data-hit')) return { x, y }
      }
      return null
    },
    { start, end },
  )
  expect(grip, 'some point of the line should be free to grab').not.toBeNull()
  await page.mouse.move(grip!.x, grip!.y)
  await page.mouse.down()
  await page.mouse.move(grip!.x + 90, grip!.y + 45, { steps: 8 })
  await page.mouse.up()

  await expect.poll(async () => (await pointsOf(page))[0].x).toBeGreaterThan(drawn[0].x)
  const moved = await pointsOf(page)
  expect(moved[1].x - drawn[1].x).toBeCloseTo(moved[0].x - drawn[0].x, 6)
  expect(moved[1].y - drawn[1].y).toBeCloseTo(moved[0].y - drawn[0].y, 6)
  await expect.poll(() => pointsOf(watcher)).toEqual(moved)

  // Out through the string, into a third browser with no session at all.
  const exported = await copiedMdt(page)
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, slug, exported)
  await expect(strokesOn(reader)).toHaveCount(1)
  // `l` keeps a tenth of MDT's unit: a point lands within half of that, about a ninth of a map pixel.
  const read = await pointsOf(reader)
  expect(read).toHaveLength(2)
  read.forEach((p, i) => {
    expect(Math.abs(p.x - moved[i].x)).toBeLessThan(0.2)
    expect(Math.abs(p.y - moved[i].y)).toBeLessThan(0.2)
  })

  await watcherContext.close()
  await readerContext.close()
})

test('Delete all drawings empties the map for the whole session and the string, and Ctrl+Z brings it back', async ({ page, browser }) => {
  await importString(page, DRAWN_SLUG, DRAWN)
  const strokes = await strokesOn(page).count()
  const pins = await pinsOn(page).count()
  expect(strokes, 'the export should carry strokes').toBeGreaterThan(0)
  expect(pins, 'the export should carry notes').toBeGreaterThan(0)

  await openSession(page, DRAWN_SLUG, 'Cleaner')
  const room = await roomOf(page)
  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, DRAWN_SLUG, room, 'Watcher')
  await expect(strokesOn(watcher)).toHaveCount(strokes)
  await expect(pinsOn(watcher)).toHaveCount(pins)

  const pulls = await page.locator('[data-pull]').count()
  expect(pulls, 'the route should keep pulls on the map').toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Delete all drawings', exact: true }).click()
  for (const p of [page, watcher]) {
    await expect(strokesOn(p)).toHaveCount(0)
    await expect(pinsOn(p)).toHaveCount(0)
  }
  await expect(page.locator('[data-pull]')).toHaveCount(pulls)

  const exported = await copiedMdt(page)
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, DRAWN_SLUG, exported)
  // The cleared route keeps its pulls: seeing them all on the reader's map is the sign the import
  // has landed, without which "no drawings" would hold of an empty map just as well.
  await expect(reader.locator('[data-pull]')).toHaveCount(pulls)
  await expect(strokesOn(reader)).toHaveCount(0)
  await expect(pinsOn(reader)).toHaveCount(0)

  await page.keyboard.press('Control+z')
  for (const p of [page, watcher]) {
    await expect(strokesOn(p)).toHaveCount(strokes)
    await expect(pinsOn(p)).toHaveCount(pins)
  }

  await watcherContext.close()
  await readerContext.close()
})
