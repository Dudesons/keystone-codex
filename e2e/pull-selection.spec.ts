// ABOUTME: Several pulls selected and acted on at once, in real browsers: by mouse beside a peer, whose
// ABOUTME: list and whose MDT string follow, and by touch on a phone, where it stays put as a peer edits the route.

import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rowTexts, rows } from './pulls'

const DESKTOP = { width: 1280, height: 720 }
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

/** A row's first line. Its footer is buttons, which do not select the row. */
const line = (page: Page, row: number) => rows(page).nth(row).locator(':scope > div').first()
const menu = (page: Page) => page.getByTestId('pull-menu')

/** The selected rows in the list's order, and the current one. */
const selection = (page: Page) =>
  rows(page).evaluateAll((items) => ({
    selected: items.flatMap((li, i) => (li.hasAttribute('data-selected') ? [i] : [])),
    current: items.findIndex((li) => li.getAttribute('aria-current') === 'true'),
  }))

/** The code of the session open on this page, read from the link it offers. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

test.describe('with a mouse', () => {
  test.use({ viewport: DESKTOP })

  test('pulls selected with Ctrl and Shift merge for a peer, and in the MDT string', async ({ page, browser }) => {
    await openSession(page, SLUG, 'Planner')
    const room = await roomOf(page)

    const watcherContext = await newParticipant(browser, DESKTOP)
    const watcher = await watcherContext.newPage()
    await acceptInvitation(watcher, SLUG, room, 'Watcher')

    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    await expect(rows(watcher)).toHaveCount(PULLS)

    await line(page, 1).click()
    await line(page, 3).click({ modifiers: ['ControlOrMeta'] })
    await line(page, 5).click({ modifiers: ['Shift'] })
    expect(await selection(page)).toEqual({ selected: [1, 3, 4, 5], current: 5 })
    expect(await page.evaluate(() => String(getSelection())), 'no text selected along with the rows').toBe('')
    // Each reader selects for themselves.
    expect((await selection(watcher)).selected).toHaveLength(1)

    let united = 0
    for (const i of [1, 3, 4, 5]) united += await forcesOf(page, i)
    await line(page, 4).click({ button: 'right' })
    await menu(page).getByRole('button', { name: 'Merge', exact: true }).click()

    // Into pull 4, which two selected pulls sat above.
    await expect(rows(page)).toHaveCount(PULLS - 3)
    expect(await selection(page)).toEqual({ selected: [2], current: 2 })
    expect(await forcesOf(page, 2)).toBe(united)
    await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

    await page.getByRole('button', { name: 'Copy MDT string' }).click()
    const exported = await page.evaluate(() => navigator.clipboard.readText())
    const readerContext = await newParticipant(browser, DESKTOP)
    const reader = await readerContext.newPage()
    await reader.goto(`./#/d/${SLUG}/route`)
    await importString(reader, exported)
    await expect(rows(reader)).toHaveCount(PULLS - 3)
    expect(await pullsAsRead(reader)).toEqual(await pullsAsRead(page))

    await watcherContext.close()
    await readerContext.close()
  })
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('pulls are selected by touch, cleared and deleted, with their menu inside the screen', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const selectSeveral = page.getByRole('button', { name: 'Select several' })

    await line(page, 1).tap()
    await selectSeveral.tap()
    await line(page, 3).tap()
    expect(await selection(page)).toEqual({ selected: [1, 3], current: 3 })

    await rows(page).nth(1).getByRole('button', { name: 'Pull actions' }).tap()
    const box = (await menu(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.viewport.width)
    await menu(page).getByRole('button', { name: 'Clear pulls' }).tap()
    await expect(rows(page).nth(1)).toContainText(EMPTY)
    await expect(rows(page).nth(3)).toContainText(EMPTY)
    await expect(rows(page).nth(2)).not.toContainText(EMPTY)
    await expect(selectSeveral).toHaveAttribute('aria-pressed', 'false')
    expect(await selection(page)).toEqual({ selected: [3], current: 3 })

    const kept = (await rowTexts(page)).filter((_, i) => i !== 1 && i !== 3)
    await selectSeveral.tap()
    await line(page, 1).tap()
    await rows(page).nth(1).getByRole('button', { name: 'Pull actions' }).tap()
    await menu(page).getByRole('button', { name: 'Delete', exact: true }).tap()
    await expect(rows(page)).toHaveCount(PULLS - 2)
    expect(await selection(page)).toEqual({ selected: [0], current: 0 })
    // The two cleared rows are gone, and nothing else changed but the numbers: neither held forces.
    const withoutNumber = (text: string) => text.replace(/^\d+\s+/, '')
    expect((await rowTexts(page)).map(withoutNumber)).toEqual(kept.map(withoutNumber))
  })

  test('taps on the map keep feeding the pull selected once a peer has added one above it', async ({ page, browser }) => {
    const plannerContext = await newParticipant(browser, DESKTOP)
    const planner = await plannerContext.newPage()
    await openSession(planner, SLUG, 'Planner')
    await acceptInvitation(page, SLUG, await roomOf(planner), 'Reader')
    await importString(planner, EXPORT)
    await planner.getByRole('button', { name: '+ Pull' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 1)
    await expect(rows(page).nth(PULLS)).toContainText(EMPTY)
    await line(page, PULLS).tap()

    await line(planner, 0).click({ button: 'right' })
    await menu(planner).getByRole('button', { name: 'Insert before' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 2)
    expect(await selection(page)).toEqual({ selected: [PULLS + 1], current: PULLS + 1 })

    const show = page.getByRole('group', { name: 'Show' })
    await show.getByRole('button', { name: 'Map' }).tap()
    // The last blip drawn: none lies over it to take the touch.
    await page.locator('[data-clone]').last().tap()
    await show.getByRole('button', { name: 'Route' }).tap()
    await expect(rows(page).nth(PULLS + 1)).not.toContainText(EMPTY)
    await expect(rows(planner).nth(PULLS + 1)).not.toContainText(EMPTY)
    await expect(rows(planner).first(), 'the pull the planner added').toContainText(EMPTY)

    await plannerContext.close()
  })
})
