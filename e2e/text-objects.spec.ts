// ABOUTME: MDT's text objects in a real browser: their look and place on the map, and what edits do.
// ABOUTME: A real export's texts, measured on screen, and the copied string read by the app's codec.

import fs from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { MAP_SCALE, MAP_WIDTH } from '../src/lib/geometry'
import type { LuaTable } from '../src/lib/mdt/cbor'
import { isTextObject, luaToObjects, type MdtText } from '../src/lib/mdt/objects'
import { decodeMdtString, encodeMdtString } from '../src/lib/mdt/string'
import { acceptInvitation, newParticipant, openSession } from './fixtures'

/** A real MDT export carrying a styled text, a text in the default style and a plain note. */
const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-text.txt', 'utf8').trim()
const TABLE = decodeMdtString(EXPORT).table

/** The export's own dungeon, by the index MDT stored. */
const SLUG = (() => {
  const mdtIndex = Number((TABLE.get('value') as LuaTable).get('currentDungeonIdx'))
  const dungeons: { slug: string; mdtIndex: number }[] = JSON.parse(
    fs.readFileSync('src/data/generated/dungeons.json', 'utf8'),
  )
  return dungeons.find((d) => d.mdtIndex === mdtIndex)!.slug
})()

/** The texts as the map lists them, and which one is the styled text: the one with a background. */
const textsOf = (table: LuaTable) => luaToObjects(table).filter(isTextObject)
const TEXTS = textsOf(TABLE)
const PINS = luaToObjects(TABLE).filter((o) => o.kind === 'note').length - TEXTS.length
const STYLED = TEXTS.findIndex((t) => t.style.background)
const PLAIN = TEXTS.findIndex((t) => !t.style.background)
const entryOf = (table: LuaTable, text: MdtText) => (table.get('objects') as LuaTable).get(text.from!) as LuaTable
const dOf = (entry: LuaTable) => entry.get('d') as LuaTable

const texts = (page: Page) => page.locator('[data-testid^="map-text-"]')
const textAt = (page: Page, index: number) => page.getByTestId(`map-text-${index}`)

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

/** The MDT string the Copy button puts on the clipboard, once it has replaced whatever was there. */
async function copiedMdt(page: Page) {
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^!/)
  return page.evaluate(() => navigator.clipboard.readText())
}

/** The text objects the copied string carries. */
const copiedTexts = async (page: Page) => textsOf(decodeMdtString(await copiedMdt(page)).table)

/**
 * Draws a line near the bottom of the map. Until #106 lands, a preset's objects take a click or a
 * drag only once an edit has adopted them, and this is one.
 */
async function drawLine(page: Page) {
  const strokes = await page.locator('[data-testid^="stroke-"]').count()
  await page.getByRole('button', { name: 'Line', exact: true }).click()
  const surface = (await page.getByTestId('draw-surface').boundingBox())!
  const start = { x: surface.x + surface.width * 0.1, y: surface.y + surface.height * 0.9 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 60, start.y - 20, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('[data-testid^="stroke-"]')).toHaveCount(strokes + 1)
}

/** The bundled font, in use: until it loads, a text is measured in the one that stands in for it. */
const fontLoaded = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Archivo Narrow' && f.status === 'loaded'),
      ),
    )
    .toBe(true)

/** Where a text is on screen, and the size its box has before the map's zoom and its own rotation. */
async function measure(page: Page, text: Locator) {
  const map = (await page.locator('[data-map-canvas]').boundingBox())!
  const box = await text.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const css = getComputedStyle(el)
    return {
      centre: { x: r.x + r.width / 2, y: r.y + r.height / 2 },
      screen: { width: r.width, height: r.height },
      width: parseFloat(css.width),
      height: parseFloat(css.height),
      padding: parseFloat(css.paddingLeft),
      fontSize: parseFloat(css.fontSize),
      color: css.color,
      background: css.backgroundColor,
    }
  })
  return { map, zoom: map.width / MAP_WIDTH, ...box }
}

/**
 * The centre MDT gives a text from what it stores and from the size of its words, on this screen:
 * `x + (0.5 - f) * textWidth, y - textHeight / 2` (`Modules/PresetText.lua:1741-1742`), MDT's y
 * pointing up.
 */
function centreInMdt(at: { x: number; y: number }, f: number, m: Awaited<ReturnType<typeof measure>>) {
  return {
    x: m.map.x + m.zoom * (at.x + (0.5 - f) * (m.width - 2 * m.padding)),
    y: m.map.y + m.zoom * (at.y + (m.height - 2 * m.padding) / 2),
  }
}

/** Within one screen pixel, which is what the browser may round a box to. */
function expectNear(actual: { x: number; y: number }, expected: { x: number; y: number }) {
  expect(Math.abs(actual.x - expected.x), `x: ${actual.x} for ${expected.x}`).toBeLessThan(1)
  expect(Math.abs(actual.y - expected.y), `y: ${actual.y} for ${expected.y}`).toBeLessThan(1)
}

test('an export’s texts lie on the map in their own style, and its plain note keeps its pin', async ({ page }) => {
  expect(STYLED, 'the export should carry a text with a background').toBeGreaterThanOrEqual(0)
  expect(PLAIN, 'and one without').toBeGreaterThanOrEqual(0)
  await importString(page, SLUG, EXPORT)
  await expect(texts(page)).toHaveText(TEXTS.map((t) => t.text))
  await expect(page.locator('[data-testid^="note-pin-"]')).toHaveCount(PINS)
  await fontLoaded(page)

  const styled = await measure(page, textAt(page, STYLED))
  expect(styled.color).toBe('rgb(255, 48, 48)')
  expect(styled.background).toBe('rgba(0, 0, 0, 0.6)')
  expect(styled.fontSize).toBeCloseTo(16 * MAP_SCALE, 1)
  expectNear(styled.centre, centreInMdt(TEXTS[STYLED].at, 0.5, styled))

  const plain = await measure(page, textAt(page, PLAIN))
  expect(plain.color).toBe('rgb(255, 255, 255)')
  expect(plain.background).toBe('rgba(0, 0, 0, 0)')
  expect(plain.fontSize).toBeCloseTo(12 * MAP_SCALE, 1)
  expectNear(plain.centre, centreInMdt(TEXTS[PLAIN].at, 0, plain))
})

test('a text zooms with the map', async ({ page }) => {
  await importString(page, SLUG, EXPORT)
  await fontLoaded(page)
  const text = textAt(page, STYLED)
  const before = await measure(page, text)
  for (let i = 0; i < 3; i++) await page.getByTitle('Zoom in').click()
  const after = await measure(page, text)
  expect(after.zoom).toBeGreaterThan(before.zoom * 1.3)
  expect(Math.abs(after.screen.width / after.zoom - before.screen.width / before.zoom)).toBeLessThan(1)
  expectNear(after.centre, centreInMdt(TEXTS[STYLED].at, 0.5, after))
})

test('a rotated text turns around its centre, the way MDT turns it', async ({ page }) => {
  // No export of ours holds a rotated text, so a copy of this one is given an angle and two lines,
  // in the fields where MDT stores them (`Modules/PresetText.lua:45-50`).
  const { table } = decodeMdtString(EXPORT)
  const d = dOf(entryOf(table, TEXTS[STYLED]))
  d.set(5, '|cff1eff00low|r to |cffff8000high|r\nover two lines')
  d.set(8, 'RIGHT')
  d.set(10, 30)
  await importString(page, SLUG, encodeMdtString(table))
  await fontLoaded(page)

  const text = textAt(page, STYLED)
  const m = await measure(page, text)
  expectNear(m.centre, centreInMdt(TEXTS[STYLED].at, 1, m))
  const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]
  expect(Math.abs(m.screen.width - m.zoom * (m.width * cos + m.height * sin))).toBeLessThan(1)
  expect(Math.abs(m.screen.height - m.zoom * (m.width * sin + m.height * cos))).toBeLessThan(1)

  // Counter-clockwise: the line climbs from its first word to its last.
  const low = text.getByText('low', { exact: true })
  const high = text.getByText('high', { exact: true })
  expect((await low.boundingBox())!.y).toBeGreaterThan((await high.boundingBox())!.y)
  await expect(low).toHaveCSS('color', 'rgb(30, 255, 0)')
  await expect(high).toHaveCSS('color', 'rgb(255, 128, 0)')
})

test('a mob under a text answers with no tool, and Erase takes the text instead', async ({ page }) => {
  await importString(page, SLUG, EXPORT)
  await fontLoaded(page)
  await drawLine(page)
  await page.keyboard.press('Escape')

  // Where the styled text lies over a mob, by what the browser itself finds under the pointer.
  const spot = await textAt(page, STYLED).evaluate((el) => {
    const r = el.getBoundingClientRect()
    for (let i = 1; i < 24; i += 1) {
      for (let j = 1; j < 8; j += 1) {
        const at = { x: r.x + (r.width * i) / 24, y: r.y + (r.height * j) / 8 }
        if (document.elementFromPoint(at.x, at.y)?.closest('[data-clone]')) return at
      }
    }
    return null
  })
  expect(spot, 'the styled text should lie over a mob, and let the pointer through to it').not.toBeNull()

  const pull = page.locator('[data-pull="0"]')
  await expect(pull).toHaveCount(0)
  await page.mouse.click(spot!.x, spot!.y)
  await expect(pull).toHaveCount(1)

  await page.getByRole('button', { name: 'Erase', exact: true }).click()
  await page.mouse.click(spot!.x, spot!.y)
  await expect(texts(page)).toHaveText(TEXTS.map((t) => t.text).filter((_, i) => i !== STYLED))
  await expect(pull).toHaveCount(1)
})

test('a text dragged here leaves in the MDT string with its flags and style', async ({ page }) => {
  await importString(page, SLUG, EXPORT)
  await drawLine(page)

  await page.getByRole('button', { name: 'Select', exact: true }).click()
  const text = textAt(page, STYLED)
  const before = (await text.boundingBox())!
  const centre = { x: before.x + before.width / 2, y: before.y + before.height / 2 }
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x - 80, centre.y + 40, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await text.boundingBox())!.x).toBeLessThan(before.x - 40)

  const source = dOf(entryOf(TABLE, TEXTS[STYLED]))
  const out = decodeMdtString(await copiedMdt(page)).table.get('objects') as LuaTable
  const entry = [...out.values()]
    .map((v) => v as LuaTable)
    .find((e) => e.get('tx') === true && dOf(e).get(5) === source.get(5))
  expect(entry, 'the dragged text should leave as a text object').toBeDefined()
  const d = dOf(entry!)
  expect([...d.keys()]).toEqual([...source.keys()])
  // The drag goes left and down, and MDT's y axis points up: both coordinates get smaller.
  expect(d.get(1) as number).toBeLessThan(source.get(1) as number)
  expect(d.get(2) as number).toBeLessThan(source.get(2) as number)
  for (const key of [3, 4, 5, 6, 7, 8, 9, 10]) expect(d.get(key)).toEqual(source.get(key))
})

test('a text rewritten keeps its style, and one emptied is deleted until an undo', async ({ page }) => {
  await importString(page, SLUG, EXPORT)
  await drawLine(page)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await textAt(page, STYLED).click()
  const field = page.getByLabel('Text', { exact: true })
  await expect(field).toHaveValue(TEXTS[STYLED].text)

  const rewritten = { text: 'rewritten', style: TEXTS[STYLED].style }
  await field.fill(rewritten.text)
  await expect(textAt(page, STYLED)).toHaveText(rewritten.text)
  expect((await copiedTexts(page))[STYLED]).toMatchObject(rewritten)

  // Still being edited: nothing is left to read, and the frame says where the text was.
  await field.fill('')
  await expect(textAt(page, STYLED)).toHaveAttribute('data-selected', 'true')
  const frame = (await textAt(page, STYLED).boundingBox())!
  expect(Math.min(frame.width, frame.height)).toBeGreaterThan(8)

  // Another tool closes the editor, and the text goes.
  const rest = TEXTS.map((t) => t.text).filter((_, i) => i !== STYLED)
  await page.getByRole('button', { name: 'Erase', exact: true }).click()
  await expect(texts(page)).toHaveText(rest)
  expect((await copiedTexts(page)).map((t) => t.text)).toEqual(rest)

  await page.keyboard.press('Control+z')
  await expect(textAt(page, STYLED)).toHaveText(rewritten.text)
  expect((await copiedTexts(page))[STYLED]).toMatchObject(rewritten)
})

test('a guest sees the host’s texts in their style, before and after an edit adopts them', async ({
  page,
  browser,
}) => {
  await importString(page, SLUG, EXPORT)
  await expect(texts(page)).toHaveCount(TEXTS.length)
  await openSession(page, SLUG, 'Writer')
  // `openSession` does not return the room code: the share link is where it appears.
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)

  const guestContext = await newParticipant(browser)
  const guest = await guestContext.newPage()
  await acceptInvitation(guest, SLUG, room, 'Reader')
  const expectInStyle = async () => {
    await expect(texts(guest)).toHaveText(TEXTS.map((t) => t.text))
    await expect(textAt(guest, STYLED)).toHaveCSS('color', 'rgb(255, 48, 48)')
    await expect(textAt(guest, STYLED)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.6)')
  }
  await expectInStyle()

  const strokes = await guest.locator('[data-testid^="stroke-"]').count()
  await drawLine(page)
  await expect(guest.locator('[data-testid^="stroke-"]')).toHaveCount(strokes + 1)
  await expectInStyle()
  await guestContext.close()
})
