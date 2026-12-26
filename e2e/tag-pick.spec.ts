// ABOUTME: A reader's pick of spell tags in a real browser: the chips outside it dim on the Overview, the pick
// ABOUTME: outlasts a reload and follows the reader to a route's briefing, and the route's link carries none of it.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { EXPORT, PULLS, SLUG, importString } from './pulls'

/** Twinfang Harrower: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`. */
const TWINFANG = '[data-mob="261554"]'

const tagButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Put forward' }).getByRole('button', { name, exact: true })
/** The chip that holds a spell's name, within a row. */
const chip = (row: Locator, name: string) =>
  row.locator('[data-chip]').filter({ has: row.page().getByRole('link', { name, exact: true }) })
/** Exact, and a link: each pull's "▸ Briefing" button and "Copy a link to this briefing" hold the word too. */
const toBriefing = (page: Page) => page.getByRole('link', { name: 'Briefing', exact: true })

test('a tag picked on the Overview dims the other chips, outlasts a reload and follows to a route’s briefing', async ({
  page,
}) => {
  await page.goto(`./#/d/${SLUG}`)
  const row = page.locator(TWINFANG)
  await expect(chip(row, 'Duostrike')).toHaveCSS('opacity', '1')
  await expect(chip(row, 'Paralyzing Shots')).toHaveCSS('opacity', '1')
  const rows = await page.locator('[data-mob]').count()

  await tagButton(page, 'TANK').click()
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(row, 'Duostrike')).toHaveCSS('opacity', '1')
  await expect(chip(row, 'Paralyzing Shots')).toHaveCSS('opacity', '0.4')
  // Dimmed where it stands: no row left the table, and the name is still a link into the codex.
  await expect(page.locator('[data-mob]')).toHaveCount(rows)
  await expect(chip(row, 'Paralyzing Shots').getByRole('link')).toHaveAttribute(
    'href',
    `#/d/${SLUG}/codex/mob/261554#spell-1294567`,
  )
  // A boss card draws its chips its own way. Rav'i: Hydrastrike is `tag: tank`, Ssscavenging `tag: dodge`.
  const ravi = page.locator('[data-boss="259445"]')
  await expect(chip(ravi, 'Hydrastrike')).toHaveCSS('opacity', '1')
  await expect(chip(ravi, 'Ssscavenging')).toHaveCSS('opacity', '0.4')

  // The browser kept it.
  await page.reload()
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page.locator(TWINFANG), 'Paralyzing Shots')).toHaveCSS('opacity', '0.4')

  // And a route's briefing reads the same pick: pull 1 of the export holds a Twinfang Harrower.
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await toBriefing(page).click()
  await expect(page.locator('[data-pull-block]')).toHaveCount(PULLS)
  const inPull = page.locator('[data-pull-block]').first().locator(TWINFANG)
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(inPull, 'Duostrike')).toHaveCSS('opacity', '1')
  await expect(chip(inPull, 'Paralyzing Shots')).toHaveCSS('opacity', '0.4')

  // Taken back there, it is taken back everywhere.
  await tagButton(page, 'TANK').click()
  await expect(chip(inPull, 'Paralyzing Shots')).toHaveCSS('opacity', '1')
  await page.goto(`./#/d/${SLUG}`)
  // The briefing is gone: what follows cannot be answered by the page being left.
  await expect(page.locator('[data-pull-block]')).toHaveCount(0)
  // A change of hash keeps the page's memory: only a reload reads what the browser stored.
  await page.reload()
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'false')
  await expect(chip(page.locator(TWINFANG), 'Paralyzing Shots')).toHaveCSS('opacity', '1')
})

test('a pick stays out of the address and out of the link a briefing copies', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await toBriefing(page).click()
  await expect(page.locator('[data-pull-block]')).toHaveCount(PULLS)

  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  /**
   * The link the briefing's button copies. The clipboard is emptied of any link first, and read until
   * it holds one again: "Link copied." may still be on screen from an earlier copy, so it proves nothing
   * about this one.
   */
  const copyLink = async () => {
    await page.evaluate(() => navigator.clipboard.writeText('nothing copied yet'))
    await page.getByRole('button', { name: 'Copy a link to this briefing' }).click()
    await expect.poll(clipboard).toContain(`#/d/${SLUG}/route/briefing`)
    return clipboard()
  }
  const address = page.url()
  const before = await copyLink()

  await tagButton(page, 'DISPEL').click()
  await expect(tagButton(page, 'DISPEL')).toHaveAttribute('aria-pressed', 'true')

  expect(page.url()).toBe(address)
  expect(await copyLink()).toBe(before)
})
