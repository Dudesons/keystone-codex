// ABOUTME: An MDT text object dragged here leaves in the copied MDT string with its style intact.
// ABOUTME: A real pointer on a real export's pin, the string read back by the app's own codec.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { LuaTable } from '../src/lib/mdt/cbor'
import { luaToObjects, type MdtNote } from '../src/lib/mdt/objects'
import { decodeMdtString } from '../src/lib/mdt/string'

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

/** The notes as the map lists them, and which pin is the styled text: the one with a background. */
const ENTRIES = TABLE.get('objects') as LuaTable
const NOTES = luaToObjects(TABLE).filter((o): o is MdtNote => o.kind === 'note')
const entryOf = (n: MdtNote) => ENTRIES.get(n.from!) as LuaTable
const dOf = (entry: LuaTable) => entry.get('d') as LuaTable
const STYLED = NOTES.findIndex((n) => entryOf(n).get('tx') === true && dOf(entryOf(n)).get(9) === true)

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

test('a text object dragged here leaves in the MDT string with its flags and style', async ({ page }) => {
  expect(STYLED, 'the export should carry a styled text object').toBeGreaterThanOrEqual(0)
  await importString(page, SLUG, EXPORT)
  await expect(page.locator('[data-testid^="note-pin-"]')).toHaveCount(NOTES.length)

  // Until #106 lands, a preset's objects take a drag only once an edit has adopted them, and
  // drawing a line is one.
  const strokes = await page.locator('[data-testid^="stroke-"]').count()
  await page.getByRole('button', { name: 'Line', exact: true }).click()
  const surface = (await page.getByTestId('draw-surface').boundingBox())!
  const start = { x: surface.x + surface.width * 0.1, y: surface.y + surface.height * 0.9 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 60, start.y - 20, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('[data-testid^="stroke-"]')).toHaveCount(strokes + 1)

  // Under Select, the pin is a handle. Grab its disc: the first twenty pixels of the button.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  const pin = page.getByTestId(`note-pin-${STYLED}`)
  const before = (await pin.boundingBox())!
  await page.mouse.move(before.x + 10, before.y + 10)
  await page.mouse.down()
  await page.mouse.move(before.x - 70, before.y + 50, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await pin.boundingBox())!.x).toBeLessThan(before.x - 40)

  const source = dOf(entryOf(NOTES[STYLED]))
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
