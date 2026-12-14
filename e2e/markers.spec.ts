// ABOUTME: Raid target markers between real browsers: read from a real MDT export, and set live.
// ABOUTME: Proves a marker reaches a peer, and leaves in a string the app reads back.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, firstDungeonSlug, newParticipant, openSession } from './fixtures'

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

/** Every marker the map draws, in its layer above the blips. */
const markersOn = (page: Page) => page.locator('[data-marker-clone]')
/** The marker drawn for one clone, if it is the one named. */
const markerOn = (page: Page, key: string, marker: number) =>
  page.locator(`[data-marker-clone="${key}"][data-marker="${marker}"]`)

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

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

  // `openSession` does not return the room code: the share link is where it appears.
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()

  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, slug, room, 'Watcher')

  await page.getByRole('button', { name: 'Raid marker', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()

  // The blip nearest the middle of the map, as `layout.spec.ts` picks one: the first in the
  // document sits under a neighbouring blip, which would take the click.
  const key = await page.evaluate(() => {
    const box = document.querySelector('[data-map-viewport]')!.getBoundingClientRect()
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    const distance = (el: Element) => {
      const r = el.getBoundingClientRect()
      return Math.hypot(r.left + r.width / 2 - centre.x, r.top + r.height / 2 - centre.y)
    }
    const [nearest] = [...document.querySelectorAll('[data-clone]')].sort((a, b) => distance(a) - distance(b))
    return nearest.getAttribute('data-clone')!
  })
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
