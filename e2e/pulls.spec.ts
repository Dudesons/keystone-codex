// ABOUTME: A pull's menu between real browsers: a merge, an insert and a clear reach a peer.
// ABOUTME: Proves the result leaves in the MDT string, which a third browser reads back.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'

/** The real export, an Altar of Fangs route of 15 pulls (`codec.test.ts` pins both facts). */
const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export.txt', 'utf8').trim()
const SLUG = 'altar-of-fangs'
const PULLS = 15
const EMPTY = 'empty — click a pack on the map'

const rows = (page: Page) => page.locator('[data-pull-row]')
/** Every row as a reader sees it: its mobs, its forces, its health. */
const rowTexts = (page: Page) => rows(page).allInnerTexts()
/** The forces a row adds, read from its `+N · P%`. */
async function forcesOf(page: Page, row: number) {
  const text = await rows(page).nth(row).innerText()
  return Number(text.match(/\+(\d+) ·/)![1])
}

/**
 * What each row says about its pull, in a form an MDT string keeps: its mob groups in any order,
 * its forces and its health. The string groups a pull's clones by mob index, so a route read back
 * from it lists a pull's mobs in that order, whatever order the session showed them in.
 */
const pullsAsRead = (page: Page) =>
  rows(page).evaluateAll((items) =>
    items.map((li) => {
      const [, mobs, forces] = [...li.querySelector('div')!.querySelectorAll(':scope > span')].map(
        (span) => span.textContent ?? '',
      )
      const health = li.querySelector('[data-testid="pull-health"]')?.textContent ?? ''
      return { mobs: mobs.split(', ').sort(), forces, health }
    }),
  )

async function importString(page: Page, mdt: string) {
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

test('a merge, an insert and a clear reach a peer, and leave in the MDT string', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Planner')
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()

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
