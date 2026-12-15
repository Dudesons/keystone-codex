// ABOUTME: Pulls between real browsers: a menu's edits reach a peer and leave in the MDT string, and a
// ABOUTME: guest's first pack, added before the room's route arrives, is kept beside the host's.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, gateRelay, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rowTexts, rows } from './pulls'

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

interface MappedClone {
  mdtIdx: number
  g?: number
}

/** Each mob's pack, by `data-clone`: a click on one mob adds its whole pack. A lone mob is its own. */
const packs = () => {
  const { enemies } = JSON.parse(fs.readFileSync(`src/data/generated/${SLUG}.json`, 'utf8'))
  return new Map<string, string>(
    enemies.flatMap((enemy: { mdtIdx: number; clones: MappedClone[] }) =>
      enemy.clones.map((clone) => {
        const key = `${enemy.mdtIdx}:${clone.mdtIdx}`
        return [key, String(clone.g ?? key)]
      }),
    ),
  )
}

/** The mobs a click reaches, under no neighbour, from the middle of the map outwards. */
const reachableMobs = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-map-viewport]')!.getBoundingClientRect()
    const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    return [...document.querySelectorAll('[data-clone]')]
      .map((blip) => {
        const r = blip.getBoundingClientRect()
        const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        return {
          key: blip.getAttribute('data-clone')!,
          distance: Math.hypot(at.x - middle.x, at.y - middle.y),
          reachable: blip.contains(document.elementFromPoint(at.x, at.y)),
        }
      })
      .filter((blip) => blip.reachable)
      .sort((a, b) => a.distance - b.distance)
      .map((blip) => blip.key)
  })

/** Each pull's mobs and forces, in any order of pulls: the percentage beside them adds up down the list. */
const pullsInAnyOrder = async (page: Page) =>
  (await pullsAsRead(page)).map(({ mobs, forces }) => `${mobs.join(', ')} ${forces.split(' ·')[0]}`).sort()

test('a merge, an insert and a clear reach a peer, and leave in the MDT string', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Planner')
  const room = await roomOf(page)

  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, SLUG, room, 'Watcher')

  await importString(page, EXPORT)
  await expect(rows(page)).toHaveCount(PULLS)
  await expect(rows(watcher)).toHaveCount(PULLS)

  // Merge down, from the row's button: pull 1 into pull 2, whose forces it now carries too.
  const united = (await forcesOf(page, 0)) + (await forcesOf(page, 1))
  await rows(page).nth(0).getByRole('button', { name: 'Pull actions' }).click()
  await page.getByRole('button', { name: 'Merge down', exact: true }).click()
  await expect(rows(page)).toHaveCount(PULLS - 1)
  expect(await forcesOf(page, 0)).toBe(united)
  await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

  // Insert after, from a right-click on the row, as in MDT.
  await rows(page).nth(1).click({ button: 'right' })
  await page.getByRole('button', { name: 'Insert after', exact: true }).click()
  await expect(rows(page)).toHaveCount(PULLS)
  await expect(rows(page).nth(2)).toContainText(EMPTY)
  await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

  // Clear the merged pull.
  await rows(page).nth(0).getByRole('button', { name: 'Pull actions' }).click()
  await page.getByRole('button', { name: 'Clear pull', exact: true }).click()
  await expect(rows(page).nth(0)).toContainText(EMPTY)
  await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

  // The copied string carries all three into a third browser, with no session at all.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await reader.goto(`./#/d/${SLUG}/route`)
  await importString(reader, exported)
  await expect(rows(reader)).toHaveCount(PULLS)
  expect(await pullsAsRead(reader)).toEqual(await pullsAsRead(page))

  await watcherContext.close()
  await readerContext.close()
})

test('a pack a guest adds before the room’s route arrives is kept, and so is the host’s', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Planner')
  const room = await roomOf(page)

  const packOf = packs()
  const [first] = await reachableMobs(page)
  await page.locator(`[data-clone="${first}"]`).click()
  await expect(rows(page).nth(0)).not.toContainText(EMPTY)

  // Held from before it joins, the guest has not asked for the room's route when it adds its pack.
  const guestContext = await newParticipant(browser)
  const guest = await guestContext.newPage()
  const gate = await gateRelay(guest)
  gate.hold()
  await acceptInvitation(guest, SLUG, room, 'Early guest')
  await expect(guest.getByText('Fetching the room’s route…')).toBeVisible()
  const other = (await reachableMobs(guest)).find((key) => packOf.get(key) !== packOf.get(first))!
  await guest.locator(`[data-clone="${other}"]`).click()
  await expect(rows(guest).nth(0)).not.toContainText(EMPTY)

  // One pull each: neither has heard of the other's. What the gate held is not counted, since the
  // guest may have been quicker than its own socket, which is the same race.
  const both = [...(await pullsInAnyOrder(page)), ...(await pullsInAnyOrder(guest))].sort()
  expect(both).toHaveLength(2)
  gate.release()

  await expect.poll(() => pullsInAnyOrder(guest)).toEqual(both)
  await expect.poll(() => pullsInAnyOrder(page)).toEqual(both)
  expect(await rowTexts(guest)).toEqual(await rowTexts(page))

  // The host's browser saves what the room holds as the host's own route: both packs are in it.
  await page.reload()
  await expect.poll(() => pullsInAnyOrder(page)).toEqual(both)

  await guestContext.close()
})
