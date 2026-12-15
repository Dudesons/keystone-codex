// ABOUTME: Raid target markers between real browsers: read from a real MDT export, and set live.
// ABOUTME: Proves a marker reaches a peer, and leaves in a string the app reads back.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, firstDungeonSlug, gateRelay, newParticipant, openSession } from './fixtures'

/** The real export, and what `src/lib/mdt/__fixtures__/README.md` records it to carry. */
const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-markers.txt', 'utf8').trim()
const SLUG = 'murder-row'
const MARKERS: Record<string, number> = {
  '11:13': 4,
  '11:16': 5,
  '11:17': 6,
  '11:18': 7,
  '11:46': 1,
  '12:5': 2,
  '12:6': 1,
  '17:5': 3,
}

/** A second real export of the same dungeon: no marker, and eleven drawings. */
const DRAWN = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-strokes.txt', 'utf8').trim()
const DRAWINGS = 11

/** Every marker the map draws, in its layer above the blips. */
const markersOn = (page: Page) => page.locator('[data-marker-clone]')
/** The marker drawn for one clone, if it is the one named. */
const markerOn = (page: Page, key: string, marker: number) =>
  page.locator(`[data-marker-clone="${key}"][data-marker="${marker}"]`)

/** Every stroke and note the map draws. */
const drawingsOn = (page: Page) => page.locator('[data-testid^="stroke-"], [data-testid^="note-pin-"]')

async function pasteString(page: Page, mdt: string) {
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await pasteString(page, mdt)
}

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

/**
 * The unmarked blip nearest the middle of the map, as `layout.spec.ts` picks one: the first in the
 * document sits under a neighbouring blip, which would take the click.
 */
const unmarkedBlip = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-map-viewport]')!.getBoundingClientRect()
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    const distance = (el: Element) => {
      const r = el.getBoundingClientRect()
      return Math.hypot(r.left + r.width / 2 - centre.x, r.top + r.height / 2 - centre.y)
    }
    const marked = new Set(
      [...document.querySelectorAll('[data-marker-clone]')].map((el) => el.getAttribute('data-marker-clone')),
    )
    const [nearest] = [...document.querySelectorAll('[data-clone]')]
      .filter((el) => !marked.has(el.getAttribute('data-clone')))
      .sort((a, b) => distance(a) - distance(b))
    return nearest.getAttribute('data-clone')!
  })

test('a route imported from MDT shows its raid markers on the right mobs', async ({ page }) => {
  await importString(page, SLUG, EXPORT)
  for (const [key, marker] of Object.entries(MARKERS)) {
    await expect(markerOn(page, key, marker)).toHaveCount(1)
  }
  await expect(markersOn(page)).toHaveCount(Object.keys(MARKERS).length)
})

test('a marker set in one browser reaches the other, and leaves in the MDT string', async ({ page, browser }) => {
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Marker')

  const room = await roomOf(page)

  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, slug, room, 'Watcher')

  await page.getByRole('button', { name: 'Raid marker', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()

  const key = await unmarkedBlip(page)
  await page.locator(`[data-clone="${key}"]`).click()

  await expect(markerOn(page, key, 1)).toHaveCount(1)
  await expect(markerOn(watcher, key, 1)).toHaveCount(1)

  // The string the first browser copies carries it into a third browser, with no session at all.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, slug, exported)
  await expect(markerOn(reader, key, 1)).toHaveCount(1)
  await expect(markersOn(reader)).toHaveCount(1)

  await watcherContext.close()
  await readerContext.close()
})

test('an import wins over a first marker set at the same moment in another browser', async ({ page, browser }) => {
  const markerGate = await gateRelay(page)
  await importString(page, SLUG, EXPORT)
  await openSession(page, SLUG, 'Marker')
  const room = await roomOf(page)

  const importerContext = await newParticipant(browser)
  const importer = await importerContext.newPage()
  const importerGate = await gateRelay(importer)
  await acceptInvitation(importer, SLUG, room, 'Importer')
  await expect(markersOn(importer)).toHaveCount(Object.keys(MARKERS).length)

  markerGate.hold()
  importerGate.hold()

  await page.getByRole('button', { name: 'Raid marker', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await page.locator(`[data-clone="${await unmarkedBlip(page)}"]`).click()
  await expect(markersOn(page)).toHaveCount(Object.keys(MARKERS).length + 1)
  // The marker is held back: the importer has not heard of it.
  await expect(markersOn(importer)).toHaveCount(Object.keys(MARKERS).length)

  await pasteString(importer, DRAWN)
  await expect(drawingsOn(importer)).toHaveCount(DRAWINGS)
  // The import is held back too: the host has not heard of it either.
  await expect(drawingsOn(page)).toHaveCount(0)

  // Each gate held something. These checks show that neither browser had heard of the other's edit
  // when it made its own, as far as what is on screen can show it. They do not show that the edits
  // were concurrent in Y.js, which the unit tests cover.
  expect(markerGate.release()).toBeGreaterThan(0)
  expect(importerGate.release()).toBeGreaterThan(0)

  // The import has reached the first browser. Messages keep their order, so once the name given
  // after it reaches the second, the marker set before it has too. Without that, the second browser
  // would show no marker simply because nothing had arrived.
  await expect(drawingsOn(page)).toHaveCount(DRAWINGS)
  await page.getByPlaceholder('Route name').fill('After the race')
  await expect(importer.getByPlaceholder('Route name')).toHaveValue('After the race')

  for (const peer of [page, importer]) {
    await expect(markersOn(peer)).toHaveCount(0)
    await expect(drawingsOn(peer)).toHaveCount(DRAWINGS)
  }

  // What leaves is the imported route: a third browser, with no session, reads it back.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  // The clipboard still holds the share link until the write lands. An MDT string starts with `!`.
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^!/)
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, SLUG, exported)
  await expect(drawingsOn(reader)).toHaveCount(DRAWINGS)
  await expect(markersOn(reader)).toHaveCount(0)

  await importerContext.close()
  await readerContext.close()
})
