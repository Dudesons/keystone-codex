// ABOUTME: The icon tags of MDT's text objects in a real browser: their size, zoom and rotation, where their images come from.
// ABOUTME: What fetches the table of icons and what does not, and the words that leave in the copied string as they came.

import fs from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { MAP_WIDTH } from '../src/lib/geometry'
import type { LuaTable } from '../src/lib/mdt/cbor'
import { isTextObject, luaToObjects, type MdtText } from '../src/lib/mdt/objects'
import { decodeMdtString, encodeMdtString } from '../src/lib/mdt/string'
import { APP, RELAY } from './urls'
import { newParticipant, requests } from './fixtures'

/** A real MDT export carrying texts none of which holds a tag. */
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

const textsOf = (table: LuaTable) => luaToObjects(table).filter(isTextObject)
const TEXTS = textsOf(TABLE)
/** The text the scenarios write into: the one with a background. */
const STYLED = TEXTS.findIndex((t) => t.style.background)
const entryOf = (table: LuaTable, text: MdtText) => (table.get('objects') as LuaTable).get(text.from!) as LuaTable
const dOf = (entry: LuaTable) => entry.get('d') as LuaTable

/** A real MDT export whose one text holds what MDT's icon picker wrote: a marker, a role, a class, a specialization. */
const PICKED = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-icons.txt', 'utf8').trim()

/** The table of icons: its chunk's address, and the icons of what the scenarios name, as the app finds them. */
const TABLE_CHUNK = '/assets/text-icons-'
const ICONS = JSON.parse(fs.readFileSync('src/data/generated/text-icons.json', 'utf8'))
const iconAddress = (icon: string) => new URL(`icons/${icon}.jpg`, APP).href

/** One of each kind of tag the app draws, with a word on either side of them. */
const EVERY_KIND = 'before {skull} {tank} {Mage} {spec:62} {spell:2825} after'
const EVERY_KIND_NAMES = ['Skull', 'Tank', 'Mage', 'Arcane Mage', 'Bloodlust']

const textAt = (page: Page, index: number) => page.getByTestId(`map-text-${index}`)

/** A copy of the export whose styled text says `words`, turned by `angle` degrees: MDT's `d[5]` and `d[10]`. */
function exportSaying(words: string, angle = 0) {
  const { table } = decodeMdtString(EXPORT)
  const d = dOf(entryOf(table, TEXTS[STYLED]))
  d.set(5, words)
  d.set(10, angle)
  return encodeMdtString(table)
}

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

/** The bundled font, in use: until it loads, a text is measured in the one that stands in for it. */
const fontLoaded = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Archivo Narrow' && f.status === 'loaded'),
      ),
    )
    .toBe(true)

/** The map's zoom, as the canvas's width on screen over its width in map pixels. */
const zoomOf = async (page: Page) => (await page.locator('[data-map-canvas]').boundingBox())!.width / MAP_WIDTH

/** What the icons say they are. Waiting for these names is what waits for the icons: while the table
    loads, a square stands in for each, with an icon's role and size and the tag for a name. */
const namesOf = (icons: Locator) => icons.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))

/** The icons of a text and what is known of the text itself, on this screen. */
async function iconsOf(page: Page, text: Locator) {
  const icons = text.getByRole('img')
  const boxes = await icons.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    }),
  )
  const frame = (await text.boundingBox())!
  const fontSize = await text.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  return { boxes, frame, side: fontSize * (await zoomOf(page)) }
}

/** Every icon is a square of the text's size on screen, and stands inside the text's own box. */
async function expectSquaresInside(page: Page, text: Locator, count: number) {
  const { boxes, frame, side } = await iconsOf(page, text)
  expect(boxes).toHaveLength(count)
  for (const box of boxes) {
    expect(Math.abs(box.width - side), `width ${box.width} for ${side}`).toBeLessThan(1)
    expect(Math.abs(box.height - side), `height ${box.height} for ${side}`).toBeLessThan(1)
    expect(box.x).toBeGreaterThanOrEqual(frame.x - 1)
    expect(box.y).toBeGreaterThanOrEqual(frame.y - 1)
    expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1)
    expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 1)
  }
}

test('every kind of tag is an icon of the text’s size, before and after a zoom, drawn from the site’s own images', async ({
  page,
}) => {
  const urls = requests(page)
  const statuses = new Map<string, number>()
  page.on('response', (response) => statuses.set(response.url(), response.status()))

  await importString(page, SLUG, exportSaying(EVERY_KIND))
  await fontLoaded(page)
  const text = textAt(page, STYLED)
  await expect.poll(() => namesOf(text.getByRole('img'))).toEqual(EVERY_KIND_NAMES)
  await expectSquaresInside(page, text, 5)

  const before = await zoomOf(page)
  for (let i = 0; i < 3; i++) await page.getByTitle('Zoom in').click()
  expect(await zoomOf(page)).toBeGreaterThan(before * 1.3)
  await expectSquaresInside(page, text, 5)

  // The three images the text needs come from the app's own origin, and nothing goes anywhere else.
  const mine = [
    iconAddress('classicon_mage'),
    iconAddress(ICONS.specs['62'].icon),
    iconAddress(ICONS.spells['2825'].icon),
  ]
  await expect.poll(() => mine.every((address) => statuses.has(address))).toBe(true)
  for (const address of mine) expect([200, 304], address).toContain(statuses.get(address))
  const allowed = [new URL(APP).origin, new URL(RELAY).origin]
  for (const url of urls) expect(allowed, url).toContain(new URL(url).origin)
})

test('the tags leave in the copied MDT string as they came', async ({ page }) => {
  await importString(page, SLUG, exportSaying(EVERY_KIND))
  await expect.poll(() => namesOf(textAt(page, STYLED).getByRole('img'))).toEqual(EVERY_KIND_NAMES)
  const copied = textsOf(decodeMdtString(await copiedMdt(page)).table)
  expect(copied.map((t) => t.text)).toContain(EVERY_KIND)
})

test('the tags MDT’s own picker wrote are icons, and leave in the copied string as they came', async ({ page }) => {
  await importString(page, SLUG, PICKED)
  await fontLoaded(page)
  const text = textAt(page, 0)
  await expect.poll(() => namesOf(text.getByRole('img'))).toEqual(['Star', 'Tank', 'Death Knight', 'Arms Warrior'])
  await expectSquaresInside(page, text, 4)

  const words = (mdt: string) => textsOf(decodeMdtString(mdt).table).map((t) => t.text)
  expect(words(await copiedMdt(page))).toEqual(words(PICKED))
})

test('a text with no such tag does not fetch the table of icons, and one with a class does', async ({ browser }) => {
  // A page that has imported a route is asked whether to replace it by the next import: each string
  // is imported in a browser of its own, and they all report to one list.
  const urls: string[] = []
  const importedIn = async (mdt: string, shown: (text: Locator) => Promise<void>) => {
    const context = await newParticipant(browser)
    const page = await context.newPage()
    page.on('request', (request) => urls.push(request.url()))
    await importString(page, SLUG, mdt)
    await shown(textAt(page, STYLED))
    // A text asks for the table as it renders, and for its font once it is drawn: with the font loaded,
    // a table it wanted is already in the list.
    await fontLoaded(page)
    await context.close()
  }

  await importedIn(EXPORT, (text) => expect(text).toBeVisible())
  expect(urls.filter((url) => url.includes(TABLE_CHUNK))).toEqual([])

  // A marker and a role are drawn by the app itself.
  await importedIn(exportSaying('{skull} {tank}'), (text) =>
    expect.poll(() => namesOf(text.getByRole('img'))).toEqual(['Skull', 'Tank']),
  )
  expect(urls.filter((url) => url.includes(TABLE_CHUNK))).toEqual([])

  // The pattern the two checks above rest on still names the chunk.
  await importedIn(exportSaying('{Mage}'), (text) =>
    expect.poll(() => namesOf(text.getByRole('img'))).toEqual(['Mage']),
  )
  expect(urls.filter((url) => url.includes(TABLE_CHUNK))).not.toEqual([])
})

test('with the table of icons gone, a tag it holds stays as written and the others are still icons', async ({
  page,
}) => {
  await page.route('**/assets/text-icons-*.js', (route) => route.fulfill({ status: 404, body: 'Not Found' }))
  await importString(page, SLUG, exportSaying('{skull} then {Mage}'))
  const text = textAt(page, STYLED)
  await expect(text).toContainText('then {Mage}')
  await expect.poll(() => namesOf(text.getByRole('img'))).toEqual(['Skull'])
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('an icon turns with its text', async ({ page }) => {
  await importString(page, SLUG, exportSaying(EVERY_KIND, 30))
  await fontLoaded(page)
  const text = textAt(page, STYLED)
  await expect.poll(() => namesOf(text.getByRole('img'))).toEqual(EVERY_KIND_NAMES)
  const { boxes, side } = await iconsOf(page, text)
  const bounding = side * (Math.cos(Math.PI / 6) + Math.sin(Math.PI / 6))
  for (const box of boxes) {
    expect(Math.abs(box.width - bounding), `width ${box.width} for ${bounding}`).toBeLessThan(1)
    expect(Math.abs(box.height - bounding), `height ${box.height} for ${bounding}`).toBeLessThan(1)
  }
})
