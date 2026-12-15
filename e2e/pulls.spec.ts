// ABOUTME: A pull's menu between real browsers: a merge, an insert and a clear reach a peer.
// ABOUTME: Proves the result leaves in the MDT string, which a third browser reads back.

import { expect, test } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rowTexts, rows } from './pulls'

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
