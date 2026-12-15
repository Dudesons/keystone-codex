// ABOUTME: What a reader has in hand in the route panel while a peer edits the list, in real browsers:
// ABOUTME: a pull being dragged, and an open briefing, each staying on its own pull.

import { expect, test, type Browser, type Page } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EXPORT, PULLS, SLUG, importString, rows } from './pulls'

const DESKTOP = { width: 1280, height: 720 }
const LAST = PULLS - 1

test.use({ viewport: DESKTOP })

/** The mobs each row lists, which name its pull: no two pulls of the export list the same. */
const pullsOf = (page: Page) =>
  rows(page).evaluateAll((items) => items.map((li) => li.querySelector('div > span:nth-of-type(2)')!.textContent!))

/** `page` as a guest of a planner who hosts the real export's pulls, and the errors `page` throws. */
async function joinPlanner(page: Page, browser: Browser) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const context = await newParticipant(browser, DESKTOP)
  const planner = await context.newPage()
  await openSession(planner, SLUG, 'Planner')
  await planner.getByRole('button', { name: 'Copy the link' }).click()
  const link = await planner.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  await importString(planner, EXPORT)
  await acceptInvitation(page, SLUG, room, 'Reader')
  await expect(rows(page)).toHaveCount(PULLS)
  const pulls = await pullsOf(page)
  expect(new Set(pulls).size).toBe(PULLS)
  return { planner, pulls, errors, close: () => context.close() }
}

const deletePull = (page: Page, row: number) =>
  rows(page).nth(row).getByRole('button', { name: 'Delete', exact: true }).click()

async function insertAbove(page: Page, row: number) {
  await rows(page).nth(row).click({ button: 'right' })
  await page.getByRole('button', { name: 'Insert before', exact: true }).click()
}

/**
 * Moves the pointer over a row's first line, then a little within it. Chromium sends `dragenter` for the
 * move that reaches an element and `dragover` for the next one, which a real mouse sends on its own.
 */
async function pointAt(page: Page, row: number) {
  const box = (await rows(page).nth(row).boundingBox())!
  await page.mouse.move(box.x + 80, box.y + 12, { steps: 4 })
  await page.mouse.move(box.x + 84, box.y + 12)
}

/** Picks a row up, and leaves it in hand: only the mouse's release ends the drag. */
async function pickUp(page: Page, row: number) {
  await rows(page).nth(row).scrollIntoViewIfNeeded()
  await pointAt(page, row)
  await page.mouse.down()
  await pointAt(page, row - 1)
  await expect(rows(page).nth(row)).toHaveClass(/opacity-40/)
}

/** The row in hand is dimmed, and the one it would land on is outlined. */
const marked = (page: Page) => page.locator('[data-pull-row].opacity-40, [data-drop-target]')

/** `pulls` once the one at `from` is dropped on the row `to`. */
const dropped = (pulls: string[], from: number, to: number) => {
  const left = pulls.filter((_, i) => i !== from)
  return [...left.slice(0, to), pulls[from], ...left.slice(to)]
}

test('the last pull, dragged while a peer deletes two above it, lands where it is dropped', async ({ page, browser }) => {
  const { planner, pulls, errors, close } = await joinPlanner(page, browser)
  await pickUp(page, LAST)
  await deletePull(planner, 0)
  await deletePull(planner, 0)
  await expect(rows(page)).toHaveCount(PULLS - 2)
  await expect(rows(page).nth(LAST - 2)).toHaveClass(/opacity-40/)

  await pointAt(page, LAST - 5)
  await expect(rows(page).nth(LAST - 5)).toHaveAttribute('data-drop-target', 'true')
  await page.mouse.up()

  const expected = dropped(pulls.slice(2), LAST - 2, LAST - 5)
  await expect.poll(() => pullsOf(planner)).toEqual(expected)
  expect(await pullsOf(page)).toEqual(expected)
  await expect(marked(page)).toHaveCount(0)
  expect(errors).toEqual([])
  await close()
})

test('a pull dragged while a peer adds one above it is the pull that moves', async ({ page, browser }) => {
  const { planner, pulls, errors, close } = await joinPlanner(page, browser)
  await pickUp(page, 4)
  await insertAbove(planner, 0)
  await expect(rows(page)).toHaveCount(PULLS + 1)

  await pointAt(page, 2)
  await page.mouse.up()
  await expect.poll(async () => (await pullsOf(planner)).slice(1)).toEqual(dropped(pulls, 4, 1))
  expect((await pullsOf(page)).slice(1)).toEqual(dropped(pulls, 4, 1))
  await expect(marked(page)).toHaveCount(0)
  expect(errors).toEqual([])
  await close()
})

test('a drag whose pull a peer deletes moves nothing, and one let go outside the list leaves no mark', async ({
  page,
  browser,
}) => {
  const { planner, pulls, errors, close } = await joinPlanner(page, browser)
  await pickUp(page, LAST)
  await deletePull(planner, LAST)
  await expect(rows(page)).toHaveCount(PULLS - 1)
  await pointAt(page, LAST - 3)
  await page.mouse.up()
  await expect(marked(page)).toHaveCount(0)

  // The list gets shorter than the number this one was picked up at: the row the drag started from goes.
  await pickUp(page, LAST - 1)
  await deletePull(planner, 0)
  await expect(rows(page)).toHaveCount(PULLS - 2)
  await expect(rows(page).nth(LAST - 2)).toHaveClass(/opacity-40/)
  await page.mouse.move(600, 400, { steps: 4 })
  await page.mouse.up()
  await expect(marked(page)).toHaveCount(0)

  expect(await pullsOf(page)).toEqual(pulls.slice(1, LAST))
  expect(await pullsOf(planner)).toEqual(pulls.slice(1, LAST))
  expect(errors).toEqual([])
  await close()
})

test('an open briefing stays on its pull as a peer adds one above, and closes when the peer deletes it', async ({
  page,
  browser,
}) => {
  const { planner, pulls, close } = await joinPlanner(page, browser)
  await rows(page).nth(2).getByRole('button', { name: 'Briefing' }).click()
  const open = rows(page).filter({ has: page.getByRole('button', { name: 'Hide' }) })
  const mobs = await open.locator('[data-mob]').allInnerTexts()
  expect(mobs.length).toBeGreaterThan(0)

  await insertAbove(planner, 0)
  await expect(rows(page)).toHaveCount(PULLS + 1)
  await expect(open).toHaveCount(1)
  await expect(open).toHaveAttribute('data-pull-row', '3')
  await expect(open).toContainText(pulls[2])
  expect(await open.locator('[data-mob]').allInnerTexts()).toEqual(mobs)

  await deletePull(planner, 3)
  await expect(rows(page)).toHaveCount(PULLS)
  await expect(open).toHaveCount(0)
  await close()
})
