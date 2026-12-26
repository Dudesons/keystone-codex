// ABOUTME: A route's briefing between real browsers: the pulls of an imported route; a link whose route, once accepted,
// ABOUTME: shows as the same briefing in a second browser and starts at its title; a guest following a host's edits.

import { expect, test, type Page } from '@playwright/test'
import { decodeMdtString, encodeMdtString } from '../src/lib/mdt/string'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, importString, rows } from './pulls'

const blocks = (page: Page) => page.locator('[data-pull-block]')
/** Every block as a reader sees it: the pull's heading, then its mobs with their chips and traps. */
const blockTexts = (page: Page) => blocks(page).allInnerTexts()
/** The briefing's own scroller, and the route's name at its top. */
const briefing = (page: Page) => page.getByTestId('route-briefing')
const title = (page: Page) => briefing(page).getByRole('heading', { level: 2 })
/**
 * The link in the pull list's heading. Exact, and a link: Playwright matches a name as a
 * substring, and each pull's own "▸ Briefing" button and "Copy a link to this briefing" hold the word too.
 */
const toBriefing = (page: Page) => page.getByRole('link', { name: 'Briefing', exact: true })
/** The same link once on the briefing. Exact: the briefing's own "Back to the map" holds the word too. */
const toMap = (page: Page) => page.getByRole('link', { name: 'Map', exact: true })
const onTheBriefing = new RegExp(`#/d/${SLUG}/route/briefing$`)
/** One of the route page's two addresses, for a reader in a session: the links between them keep its room. */
const inRoom = (path: 'route' | 'route/briefing', room: string) => new RegExp(`#/d/${SLUG}/${path}\\?room=${room}$`)

/** The name MDT gave the real export: the briefing's title. */
const NAME = String(decodeMdtString(EXPORT).table.get('text'))

/**
 * Another route than the export's, for the same dungeon: the export under a name of its own and no uid.
 * A reader who holds it is offered the export as a route they do not have, with the *Load this route* card;
 * a route they had would be offered through the import list.
 */
const OWN_NAME = 'The reader’s own'
const OWN = (() => {
  const { table } = decodeMdtString(EXPORT)
  table.delete('uid')
  table.set('text', OWN_NAME)
  return encodeMdtString(table)
})()

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

/** The link the briefing's button copies, from a browser that imported the real export. */
async function briefingLinkOf(page: Page) {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await toBriefing(page).click()
  await expect(blocks(page)).toHaveCount(PULLS)
  await page.getByRole('button', { name: 'Copy a link to this briefing' }).click()
  await expect(page.getByText('Link copied.')).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}

/**
 * Waits until the briefing has stopped moving: its scroll position, the same for twenty frames.
 * A smooth scroll takes its time, and what is asserted during one is a page still on its way.
 */
const scrollAtRest = (page: Page) =>
  briefing(page).evaluate(
    (scroller) =>
      new Promise<void>((resolve) => {
        let last = scroller.scrollTop
        let still = 0
        const frame = () => {
          still = scroller.scrollTop === last ? still + 1 : 0
          last = scroller.scrollTop
          if (still >= 20) resolve()
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
  )

test('the briefing lists the pulls of an imported route', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await expect(rows(page)).toHaveCount(PULLS)

  await toBriefing(page).click()
  await expect(page).toHaveURL(onTheBriefing)
  await expect(blocks(page)).toHaveCount(PULLS)
  // In the map's place, not beside it.
  await expect(page.locator('[data-map-viewport]')).toHaveCount(0)

  // Pull 1 of the export: five mobs, the most dangerous first, each with its unit count.
  const first = blocks(page).first()
  await expect(first).toContainText('Pull 1')
  await expect(first.locator('[data-mob]')).toHaveCount(5)
  await expect(first.locator('[data-mob]').first()).toContainText('3×')
  await expect(first.locator('[data-mob]').first()).toContainText('Primal Serpent')
  await expect(first.locator('[data-mob]').last()).toContainText('Venom Leech')
  // A trap is read without a click.
  await expect(first.locator('details[data-trap] p').first()).toBeVisible()

  // The block's forces are the ones its row in the panel shows.
  await expect(rows(page).first()).toContainText(await first.locator('[data-pull-forces]').innerText())

  // And the way back.
  await toMap(page).click()
  await expect(page.locator('[data-map-viewport]')).toBeVisible()
  await expect(rows(page)).toHaveCount(PULLS)
})

test('a briefing link brings a second browser to the same briefing', async ({ page, browser }) => {
  const link = await briefingLinkOf(page)
  const read = await blockTexts(page)
  // The deployed sub-path has to be in there, or the link is dead off this machine.
  expect(link).toContain('/keystone-codex/')
  expect(link).toContain(`#/d/${SLUG}/route/briefing?route=`)

  const context = await newParticipant(browser)
  const second = await context.newPage()
  try {
    await second.goto(link)
    await expect(second.getByText('This link carries a route')).toBeVisible()
    // Nothing is loaded until it is accepted: the briefing is the fresh route's.
    await expect(second.getByText('This route holds no mob yet')).toBeVisible()
    await expect(blocks(second)).toHaveCount(0)

    await second.getByRole('button', { name: 'Load this route' }).click()
    await expect(second).toHaveURL(onTheBriefing)
    await expect(blocks(second)).toHaveCount(PULLS)
    expect(await blockTexts(second)).toEqual(read)
  } finally {
    await context.close()
  }
})

test('a briefing link accepted while reading a longer route shows the route it carried from its title', async ({
  page,
  browser,
}) => {
  const link = await briefingLinkOf(page)

  const context = await newParticipant(browser)
  const reader = await context.newPage()
  try {
    // A route of the reader's own, one pull longer than the link's, read from the middle.
    await reader.goto(`./#/d/${SLUG}/route`)
    await importString(reader, OWN)
    await reader.getByRole('button', { name: '+ Pull' }).click()
    await expect(rows(reader)).toHaveCount(PULLS + 1)
    await toBriefing(reader).click()
    await expect(blocks(reader)).toHaveCount(PULLS + 1)
    await expect(title(reader)).toHaveText(OWN_NAME)
    await rows(reader).nth(7).click()
    await expect(blocks(reader).nth(7)).toBeInViewport()
    await scrollAtRest(reader)
    await expect(title(reader)).not.toBeInViewport()

    // The link changes the address of the page that is open: the reader's route stays where it was read.
    await reader.goto(link)
    await expect(reader.getByText('This link carries a route')).toBeVisible()
    await expect(blocks(reader)).toHaveCount(PULLS + 1)
    await expect(title(reader)).not.toBeInViewport()

    // The panel makes the last pull of an imported route current one render before the route comes in, and
    // the reader's longer route has a block at that place: a smooth scroll towards it has begun by then.
    // The briefing must end at the top of the route that came in, not on its way to that block.
    await reader.getByRole('button', { name: 'Load this route' }).click()
    await expect(reader).toHaveURL(onTheBriefing)
    await expect(blocks(reader)).toHaveCount(PULLS)
    await expect(title(reader)).toHaveText(NAME)
    await scrollAtRest(reader)
    await expect(title(reader)).toBeInViewport({ ratio: 1 })
  } finally {
    await context.close()
  }
})

test('a guest sees the pulls the host adds on the briefing, after a reload there, and back on the map', async ({
  page,
  browser,
}) => {
  await openSession(page, SLUG, 'Host')
  const room = await roomOf(page)

  const context = await newParticipant(browser)
  const guest = await context.newPage()
  try {
    await acceptInvitation(guest, SLUG, room, 'Guest')
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    await expect(rows(guest)).toHaveCount(PULLS)

    // The link keeps the room in the address, and the session goes on.
    await toBriefing(guest).click()
    await expect(guest).toHaveURL(inRoom('route/briefing', room))
    await expect(blocks(guest)).toHaveCount(PULLS)
    await expect(guest.getByText('SHARED SESSION')).toBeVisible()

    await page.getByRole('button', { name: '+ Pull' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 1)
    await expect(blocks(guest)).toHaveCount(PULLS + 1)
    await expect(blocks(guest).last()).toContainText(EMPTY)

    // A reload on the briefing offers the room again, as one on the map does: with no room in the
    // address the guest would be left reading a route of their own, and nothing would say so.
    await guest.reload()
    const dialog = guest.getByRole('dialog')
    await dialog.getByLabel('Your name').fill('Guest')
    await dialog.getByRole('button', { name: `Join room ${room}` }).click()
    await expect(guest.getByText('SHARED SESSION')).toBeVisible()
    await expect(guest).toHaveURL(inRoom('route/briefing', room))
    await expect(blocks(guest)).toHaveCount(PULLS + 1)

    // And it goes on back on the map, whose address keeps the room too.
    await toMap(guest).click()
    await expect(guest).toHaveURL(inRoom('route', room))
    await expect(guest.locator('[data-map-viewport]')).toBeVisible()
    await expect(guest.getByText('SHARED SESSION')).toBeVisible()

    await page.getByRole('button', { name: '+ Pull' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 2)
    await expect(rows(guest)).toHaveCount(PULLS + 2)
    await expect(guest.getByText('SHARED SESSION')).toBeVisible()
  } finally {
    await context.close()
  }
})
