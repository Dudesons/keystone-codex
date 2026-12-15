// ABOUTME: The line, the move and the clear between real browsers, and out through an MDT string.
// ABOUTME: Real pointer drags, because jsdom lays the map out at zero and models no pointer capture.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { MAP_SCALE } from '../src/lib/geometry'
import type { LuaTable } from '../src/lib/mdt/cbor'
import { luaToObjects } from '../src/lib/mdt/objects'
import { decodeMdtString, encodeMdtString } from '../src/lib/mdt/string'
import { acceptInvitation, firstDungeonSlug, gateRelay, newParticipant, openSession } from './fixtures'

/** A real MDT export carrying notes, strokes and arrows, on its own dungeon. */
const DRAWN = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-strokes.txt', 'utf8').trim()
const DRAWN_SLUG = 'murder-row'

/** A real MDT export whose one stroke was partly rubbed out with MDT's eraser, on the same dungeon. */
const ERASED = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-icons.txt', 'utf8').trim()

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

/** Draws a line with the Line tool. */
async function drawLine(page: Page) {
  await page.getByRole('button', { name: 'Line', exact: true }).click()
  const box = (await page.getByTestId('draw-surface').boundingBox())!
  const start = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 }
  const end = { x: start.x + 160, y: start.y + 60 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()
}

/** Moves the first stroke on the map with the Select tool, by its first piece and right and down by default. */
async function dragStroke(page: Page, { by = { x: 90, y: 45 }, steps = 8, piece = 0 } = {}) {
  // Under Select the line is a handle. Grab it where nothing sits over it: a mob drawn on top would
  // take the press instead.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  const grip = await page.locator('[data-testid="stroke-0"] > [data-hit]').nth(piece).evaluate((handle) => {
    const line = handle as SVGPolylineElement
    for (let i = 1; i < 20; i += 1) {
      const at = line.getPointAtLength((line.getTotalLength() * i) / 20).matrixTransform(line.getScreenCTM()!)
      if (document.elementFromPoint(at.x, at.y) === line) return { x: at.x, y: at.y }
    }
    return null
  })
  expect(grip, 'some point of the line should be free to grab').not.toBeNull()
  await page.mouse.move(grip!.x, grip!.y)
  await page.mouse.down()
  await page.mouse.move(grip!.x + by.x, grip!.y + by.y, { steps })
  await page.mouse.up()
}

test('a line drawn and moved in one browser reaches the other, and leaves in the MDT string', async ({ page, browser }) => {
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Liner')
  const room = await roomOf(page)
  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, slug, room, 'Watcher')

  await drawLine(page)

  await expect(strokesOn(watcher)).toHaveCount(1)
  const drawn = await pointsOf(page)
  expect(drawn).toHaveLength(2)
  await expect.poll(() => pointsOf(watcher)).toEqual(drawn)

  await dragStroke(page)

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

test('an imported stroke is moved and an imported note erased with no edit before, and the rest leaves as MDT wrote it', async ({ page }) => {
  const { table } = decodeMdtString(DRAWN)
  const read = luaToObjects(table)
  const stroke = read.find((o) => o.kind === 'stroke')!
  const note = read.find((o) => o.kind === 'note')!
  await importString(page, DRAWN_SLUG, DRAWN)
  await expect(strokesOn(page)).toHaveCount(read.filter((o) => o.kind === 'stroke').length)
  const pins = await pinsOn(page).count()
  const before = await pointsOf(page)

  await dragStroke(page)
  await expect.poll(async () => (await pointsOf(page))[0].x).toBeGreaterThan(before[0].x)
  const moved = await pointsOf(page)
  await page.getByRole('button', { name: 'Erase', exact: true }).click()
  await pinsOn(page).first().click()
  await expect(pinsOn(page)).toHaveCount(pins - 1)

  const copied = decodeMdtString(await copiedMdt(page)).table
  const entries = [...(table.get('objects') as LuaTable)].filter(([key]) => key !== note.from)
  expect([...(copied.get('objects') as LuaTable).values()]).toEqual(
    entries.map(([key, entry]) => (key === stroke.from ? expect.anything() : entry)),
  )
  const out = luaToObjects(copied).find((o) => o.kind === 'stroke')!
  // The two ends, to the tenth of MDT's unit that `l` keeps, as for the line above.
  for (const [p, q] of [
    [out.points[0], moved[0]],
    [out.points.at(-1)!, moved.at(-1)!],
  ]) {
    expect(Math.abs(p.x - q.x)).toBeLessThan(0.2)
    expect(Math.abs(p.y - q.y)).toBeLessThan(0.2)
  }
})

test('a stroke partly erased in MDT shows its gaps, and leaves with the same pieces where it was dragged', async ({ page }) => {
  const { table } = decodeMdtString(ERASED)
  const { from } = luaToObjects(table).find((o) => o.kind === 'stroke')!
  const entriesOf = (t: LuaTable) => t.get('objects') as LuaTable
  const segmentsOf = (t: LuaTable) => [...((entriesOf(t).get(from!) as LuaTable).get('l') as LuaTable).values()].map(Number)
  /** Where the pen was lifted, in `l`'s own terms: a segment that does not start where the last one ended. */
  const gapsOf = (l: number[]) =>
    l.flatMap((_, i) => (i > 0 && i % 4 === 0 && (l[i] !== l[i - 2] || l[i + 1] !== l[i - 1]) ? [i / 4] : []))
  expect(gapsOf(segmentsOf(table)), 'the export should carry a stroke with gaps').toHaveLength(2)

  await importString(page, DRAWN_SLUG, ERASED)
  await expect(strokesOn(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  // What the browser paints, and what it lets the pointer reach, halfway across each gap and just before
  // the line stops for it. A mob may cover either on screen, so the bands are asked, not the topmost element.
  const across = await page.getByTestId('stroke-0').evaluate((group) => {
    const lines = [...group.querySelectorAll<SVGPolylineElement>('polyline:not([data-hit])')]
    const bands = [...group.querySelectorAll<SVGPolylineElement>('[data-hit]')]
    const reading = (p: DOMPoint) => ({
      painted: lines.some((line) => line.isPointInStroke(p)),
      held: bands.some((band) => band.isPointInStroke(p)),
    })
    return lines.slice(1).map((line, i) => {
      const before = lines[i].points.getItem(lines[i].points.numberOfItems - 1)
      const after = line.points.getItem(0)
      const inside = lines[i].getPointAtLength(lines[i].getTotalLength() - 1)
      return {
        gap: reading(new DOMPoint((before.x + after.x) / 2, (before.y + after.y) / 2)),
        line: reading(new DOMPoint(inside.x, inside.y)),
      }
    })
  })
  expect(across).toEqual(
    [0, 1].map(() => ({ gap: { painted: false, held: false }, line: { painted: true, held: true } })),
  )
  await page.keyboard.press('Escape')

  // By the middle piece, a single segment: the whole stroke follows.
  const before = await pointsOf(page)
  await dragStroke(page, { piece: 1 })
  await expect.poll(async () => (await pointsOf(page))[0].x).toBeGreaterThan(before[0].x)
  const moved = await pointsOf(page)
  const by = { x: (moved[0].x - before[0].x) / MAP_SCALE, y: -(moved[0].y - before[0].y) / MAP_SCALE }

  const copied = decodeMdtString(await copiedMdt(page)).table
  const [was, is] = [segmentsOf(table), segmentsOf(copied)]
  expect(is).toHaveLength(was.length)
  expect(gapsOf(is)).toEqual(gapsOf(was))
  // Each end to the tenth of MDT's unit that `l` keeps.
  is.forEach((v, i) => expect(Math.abs(v - was[i] - (i % 2 ? by.y : by.x))).toBeLessThan(0.06))
  // The text beside it was not touched, and goes out as MDT wrote it.
  for (const [key, entry] of entriesOf(table)) if (key !== from) expect(entriesOf(copied).get(key)).toEqual(entry)
})

test('a dot MDT’s eraser left of a stroke is a handle of it, like any other piece', async ({ page }) => {
  // No export of ours holds one, so a copy of this one keeps its first segment, and a segment of no
  // length where the stroke ended: what MDT's line tool can end on (`Modules/Toolbar.lua:491-507`),
  // once the segment before it is erased.
  const { table } = decodeMdtString(ERASED)
  const { from } = luaToObjects(table).find((o) => o.kind === 'stroke')!
  const entry = (table.get('objects') as LuaTable).get(from!) as LuaTable
  const l = [...(entry.get('l') as LuaTable).values()]
  const kept = [...l.slice(0, 4), ...l.slice(-2), ...l.slice(-2)]
  entry.set('l', new Map(kept.map((v, i) => [i + 1, v])))
  await importString(page, DRAWN_SLUG, encodeMdtString(table))
  await expect(strokesOn(page)).toHaveCount(1)

  const before = await pointsOf(page)
  await dragStroke(page, { by: { x: -90, y: 45 }, piece: 1 })
  await expect.poll(async () => (await pointsOf(page))[0].x).toBeLessThan(before[0].x)
})

test('a line one browser deletes while the other moves it comes back where it was moved, on Ctrl+Z', async ({ page, browser }) => {
  const eraserGate = await gateRelay(page)
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Eraser')
  const room = await roomOf(page)
  const moverContext = await newParticipant(browser)
  const mover = await moverContext.newPage()
  const moverGate = await gateRelay(mover)
  await acceptInvitation(mover, slug, room, 'Mover')
  await drawLine(page)
  await expect(strokesOn(mover)).toHaveCount(1)
  const drawn = await pointsOf(page)

  eraserGate.hold()
  moverGate.hold()
  await page.getByRole('button', { name: 'Delete all drawings', exact: true }).click()
  await expect(strokesOn(page)).toHaveCount(0)
  // The removal is held back: the line is still there for the other browser to move.
  await expect(strokesOn(mover)).toHaveCount(1)
  await dragStroke(mover)
  await expect.poll(async () => (await pointsOf(mover))[0].x).toBeGreaterThan(drawn[0].x)
  const moved = await pointsOf(mover)
  expect(eraserGate.release()).toBeGreaterThan(0)
  expect(moverGate.release()).toBeGreaterThan(0)

  await expect(strokesOn(mover)).toHaveCount(0)
  // Nothing on the first map can show that the move has arrived: the line is gone there. Messages
  // keep their order, so a name given after the move and read here says it has.
  await mover.getByPlaceholder('Route name').fill('After the race')
  await expect(page.getByPlaceholder('Route name')).toHaveValue('After the race')

  await page.keyboard.press('Control+z')
  for (const peer of [page, mover]) {
    await expect(strokesOn(peer)).toHaveCount(1)
    await expect.poll(() => pointsOf(peer)).toEqual(moved)
  }

  await moverContext.close()
})

// At the zoom the map opens at, a line's handle is about 4 px wide on screen: the hand is off it
// before it has gone the 4 px that tell a drag from a click.
for (const [hand, steps] of [
  ['slow', 60],
  ['fast', 1],
] as const) {
  test(`a line dragged across itself by a ${hand} hand moves, at the zoom the map opens at`, async ({ page }) => {
    await page.goto(`./#/d/${await firstDungeonSlug(page)}/route`)
    await drawLine(page)
    const drawn = await pointsOf(page)

    await dragStroke(page, { by: { x: -30, y: 80 }, steps })

    await expect.poll(async () => (await pointsOf(page))[0].y).toBeGreaterThan(drawn[0].y)
    const moved = await pointsOf(page)
    const by = { x: moved[0].x - drawn[0].x, y: moved[0].y - drawn[0].y }
    expect(by.x / by.y).toBeCloseTo(-30 / 80, 2)
    expect(moved[1].x - drawn[1].x).toBeCloseTo(by.x, 6)
    expect(moved[1].y - drawn[1].y).toBeCloseTo(by.y, 6)
  })
}

test('a note’s pin grabbed by its edge moves, and a click on it still selects it', async ({ page }) => {
  await page.goto(`./#/d/${await firstDungeonSlug(page)}/route`)
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  const surface = (await page.getByTestId('draw-surface').boundingBox())!
  await page.mouse.click(surface.x + surface.width * 0.5, surface.y + surface.height * 0.5)
  await expect(pinsOn(page)).toHaveCount(1)
  // Drops the tool and the selection the new note came with.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await expect(pinsOn(page)).not.toHaveAttribute('data-selected')

  const before = (await pinsOn(page).boundingBox())!
  const edge = { x: before.x + 2, y: before.y + before.height / 2 }
  await page.mouse.move(edge.x, edge.y)
  await page.mouse.down()
  await page.mouse.move(edge.x - 60, edge.y, { steps: 8 })
  await page.mouse.up()

  await expect.poll(async () => Math.round((await pinsOn(page).boundingBox())!.x - before.x)).toBe(-60)
  await expect(pinsOn(page)).not.toHaveAttribute('data-selected')
  await pinsOn(page).click()
  await expect(pinsOn(page)).toHaveAttribute('data-selected', 'true')
})
