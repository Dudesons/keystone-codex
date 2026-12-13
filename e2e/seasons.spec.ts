// ABOUTME: A preview season in the real build: picked from the home page's menu, announced on its dungeons.
// ABOUTME: Proves on Season 3's real data what the unit tests prove on a stand-in season list.

import fs from 'node:fs'
import { test, expect } from '@playwright/test'

/**
 * The development version Thraegar's Stand was extracted from, which its banner has to cite. Read
 * when the test needs it, not at import: a refresh of the preview moves it, and before Season 3's
 * data lands the file does not exist and the test has to fail on the page rather than on loading.
 */
const devVersion = (): string =>
  JSON.parse(fs.readFileSync('src/data/generated/thraegars-stand.json', 'utf8')).mdtVersion

test('the menu picks the preview, and the address keeps the pick', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Season' }).selectOption('midnight-3')

  await expect(page).toHaveURL(/#\/\?season=midnight-3$/)
  await expect(page.getByRole('note')).toContainText('Season 3 — preview, not live yet')
  await expect(page.locator('section[data-season="midnight-3"] a[href*="#/d/"]')).toHaveCount(8)
})

test('a dungeon MDT has not populated says so, and leads back to its season', async ({ page }) => {
  await page.goto('./#/?season=midnight-3')
  await page.locator('section[data-season="midnight-3"] a[href*="#/d/thraegars-stand"]').click()

  const banner = page.getByRole('note')
  await expect(banner).toContainText('preview, not live yet')
  await expect(banner).toContainText(`MDT dev data ${devVersion()}`)
  await expect(page.getByText('has no mobs for this dungeon yet')).toBeVisible()

  await page.getByRole('link', { name: '←' }).click()
  await expect(page).toHaveURL(/#\/\?season=midnight-3$/)
})
