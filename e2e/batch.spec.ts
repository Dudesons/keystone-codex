// ABOUTME: A real batch exported from MDT, imported in a real browser: picked from the list, written into
// ABOUTME: each dungeon's list, matched on a second paste, offered by a link, and imported on a phone.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const BATCH = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-batch.txt', 'utf8').trim()
/** What `src/lib/mdt/__fixtures__/README.md` records the batch to carry, in the string's order. */
const ROUTES = [
  { name: 'batch route 1', slug: 'murder-row', dungeon: 'Murder Row' },
  { name: 'batch route 2', slug: 'murder-row', dungeon: 'Murder Row' },
  { name: 'batch route 3', slug: 'murder-row', dungeon: 'Murder Row' },
  { name: 'batch route 4', slug: 'murder-row', dungeon: 'Murder Row' },
  { name: 'batch route 5', slug: 'den-of-nalorakk', dungeon: 'Den of Nalorakk' },
  { name: 'batch route 6', slug: 'den-of-nalorakk', dungeon: 'Den of Nalorakk' },
  { name: 'batch route 7', slug: 'the-blinding-vale', dungeon: 'The Blinding Vale' },
  { name: 'batch route 8', slug: 'the-blinding-vale', dungeon: 'The Blinding Vale' },
]
const PAGE = ROUTES[0]
const OTHER = ROUTES.find((r) => r.slug !== PAGE.slug)!
const ALL = `Import (${ROUTES.length})`
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

const nameField = (page: Page) => page.getByPlaceholder('Route name')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Import routes' })

async function paste(page: Page) {
  await page.getByPlaceholder('Paste an MDT string here').fill(BATCH)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog(page)).toBeVisible()
}

test('a batch pasted on one dungeon fills every dungeon’s list', async ({ page }) => {
  await page.goto(`./#/d/${PAGE.slug}/route`)
  await paste(page)
  for (const route of ROUTES) {
    await expect(dialog(page).getByRole('checkbox', { name: new RegExp(`^${route.name}`) })).toBeChecked()
  }
  await dialog(page).getByRole('button', { name: ALL }).click()

  const report = page.getByTestId('import-report')
  for (const route of ROUTES) await expect(report.getByText(`“${route.name}” added.`)).toBeVisible()
  await expect(nameField(page)).toHaveValue(PAGE.name)

  await report.getByRole('link', { name: `Open ${OTHER.dungeon}` }).click()
  await expect(page).toHaveURL(new RegExp(`#/d/${OTHER.slug}/route`))
  await expect(nameField(page)).toHaveValue(OTHER.name)
  await page.reload()
  await expect(nameField(page)).toHaveValue(OTHER.name)
})

test('the same batch pasted again offers to replace each route', async ({ page }) => {
  await page.goto(`./#/d/${PAGE.slug}/route`)
  await paste(page)
  await dialog(page).getByRole('button', { name: ALL }).click()
  await paste(page)
  for (const route of ROUTES) {
    await expect(dialog(page).getByRole('checkbox', { name: `Replace “${route.name}”` })).not.toBeChecked()
  }
  await dialog(page).getByRole('checkbox', { name: `Replace “${PAGE.name}”` }).check()
  await dialog(page).getByRole('button', { name: ALL }).click()
  const report = page.getByTestId('import-report')
  await expect(report.getByText(`“${PAGE.name}” replaced “${PAGE.name}”.`)).toBeVisible()
  await expect(report.getByText(`“${OTHER.name} 2” added as a copy: you already had “${OTHER.name}”.`)).toBeVisible()
})

test('a link carrying a batch shows the list', async ({ page }) => {
  await page.goto(`./#/d/${PAGE.slug}/route?route=${encodeURIComponent(BATCH)}`)
  await expect(dialog(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Load this route' })).toHaveCount(0)
  await dialog(page).getByRole('button', { name: ALL }).click()
  await expect(nameField(page)).toHaveValue(PAGE.name)
  await expect(page).not.toHaveURL(/route=/)
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the list fits the screen and imports by touch', async ({ page }) => {
    // The route panel is in front on a phone's arrival (`DungeonPage.tsx:391-394`).
    await page.goto(`./#/d/${PAGE.slug}/route`)
    await page.getByPlaceholder('Paste an MDT string here').fill(BATCH)
    await page.getByRole('button', { name: 'Import', exact: true }).tap()
    await expect(dialog(page)).toBeVisible()
    const box = (await dialog(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    const importButton = dialog(page).getByRole('button', { name: ALL })
    await expect(importButton).toBeInViewport()
    await importButton.tap()
    await expect(page.getByTestId('import-report')).toBeVisible()
  })
})
