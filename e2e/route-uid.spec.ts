// ABOUTME: The uid a route gets at its first export, in real browsers: a later version of the route replaces
// ABOUTME: the first in somebody else's list, and everyone in a session exports the room's route under one uid.

import { expect, test, type Page } from '@playwright/test'
import { decodeMdtString, encodeMdtString } from '../src/lib/mdt/string'
import { acceptInvitation, gateRelay, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, importString, reachableMobs, rows } from './pulls'
import { copiedMdt } from './texts'

const MDT_UID = /^[a-zA-Z0-9()]{11}$/
const uidOf = (mdt: string) => decodeMdtString(mdt).table.get('uid')

/** The real export, as this app would have written it had the route been made here: with no uid yet. */
const { name: NAME, mdt: MADE_HERE } = (() => {
  const { table } = decodeMdtString(EXPORT)
  table.delete('uid')
  return { name: String(table.get('text')), mdt: encodeMdtString(table) }
})()

/** The uid of the route the dungeon has open, as the browser has it saved. */
async function savedUid(page: Page) {
  const mdt = await page.evaluate((slug) => {
    const { current } = JSON.parse(localStorage.getItem(`midnight-codex:routes:${slug}`)!)
    return localStorage.getItem(`midnight-codex:routes:${slug}:${current}`)!
  }, SLUG)
  return uidOf(mdt)
}

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

/** Adds a pack to the route's first pull, with a click on the map. */
async function pullAPack(page: Page) {
  const [mob] = await reachableMobs(page)
  await page.locator(`[data-clone="${mob}"]`).click()
  await expect(rows(page).nth(0)).not.toContainText(EMPTY)
}

test('a route changed and copied again replaces its first version in another reader’s list', async ({ page, browser }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, MADE_HERE)
  await expect(rows(page)).toHaveCount(PULLS)
  const first = await copiedMdt(page)
  expect(uidOf(first)).toMatch(MDT_UID)

  await page.reload()
  await page.getByRole('button', { name: '+ Pull' }).click()
  await expect(rows(page)).toHaveCount(PULLS + 1)
  const second = await copiedMdt(page)
  expect(uidOf(second)).toBe(uidOf(first))

  const context = await newParticipant(browser)
  const reader = await context.newPage()
  await reader.goto(`./#/d/${SLUG}/route`)
  await importString(reader, first)
  await expect(rows(reader)).toHaveCount(PULLS)

  await importString(reader, second)
  const list = reader.getByRole('dialog', { name: 'Import a route' })
  await list.getByRole('checkbox', { name: `Replace “${NAME}”` }).check()
  await list.getByRole('button', { name: 'Import (1)' }).click()
  await expect(reader.getByTestId('import-report').getByText(`“${NAME}” replaced “${NAME}”.`)).toBeVisible()
  await expect(rows(reader)).toHaveCount(PULLS + 1)
  await context.close()
})

test('a guest’s copy gives the room’s route the uid the host then exports it under', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Planner')
  await importString(page, MADE_HERE)
  await expect(rows(page)).toHaveCount(PULLS)
  const room = await roomOf(page)
  const context = await newParticipant(browser)
  const guest = await context.newPage()
  await acceptInvitation(guest, SLUG, room, 'Guest')
  await expect(rows(guest)).toHaveCount(PULLS)

  const uid = uidOf(await copiedMdt(guest))
  expect(uid).toMatch(MDT_UID)
  // Waited for where the host's browser saves it: copying before it arrives would give the route another.
  await expect.poll(() => savedUid(page)).toBe(uid)
  expect(uidOf(await copiedMdt(page))).toBe(uid)
  await context.close()
})

test('a guest who copies before the room’s route arrives leaves its uid as it was', async ({ page, browser }) => {
  // Built in this visit and never imported, the route has no preset under it, and neither has the document
  // of a guest who has received nothing: a uid the guest wrote would be under the route's own key.
  await openSession(page, SLUG, 'Planner')
  await pullAPack(page)
  const room = await roomOf(page)
  const uid = uidOf(await copiedMdt(page))
  expect(uid).toMatch(MDT_UID)

  const context = await newParticipant(browser)
  const guest = await context.newPage()
  const gate = await gateRelay(guest)
  gate.hold()
  await acceptInvitation(guest, SLUG, room, 'Early guest')
  await expect(guest.getByText('Fetching the room’s route…')).toBeVisible()
  await pullAPack(guest)
  expect(uidOf(await copiedMdt(guest))).toBeUndefined()

  gate.release()
  // One pull each, side by side: each browser has heard of the other's.
  await expect(rows(guest)).toHaveCount(2)
  await expect(rows(page)).toHaveCount(2)
  expect(uidOf(await copiedMdt(guest))).toBe(uid)
  expect(uidOf(await copiedMdt(page))).toBe(uid)
  await context.close()
})
