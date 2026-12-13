// ABOUTME: A preview season in the real build: picked from the home page's menu, announced on its dungeons.
// ABOUTME: Reads the preview and its dungeons from the generated data, so a refresh of the preview does not break it.

import fs from 'node:fs'
import { test, expect } from '@playwright/test'

interface PreviewDungeon {
  slug: string
  mdtVersion: string
  enemyCount: number
}

/**
 * The preview season's id and its dungeons, read from the generated files. Read when a test needs
 * them, not at import: a missing file would otherwise turn into a load failure of the whole spec
 * rather than a failure of the test that needed it, and a refresh of the preview moves them.
 */
const preview = (): { id: string; dungeons: PreviewDungeon[] } => {
  const read = (file: string) => JSON.parse(fs.readFileSync(`src/data/generated/${file}`, 'utf8'))
  const season = read('seasons.json').find((s: { status: string }) => s.status === 'preview')
  return {
    id: season.id,
    dungeons: season.dungeons.map((slug: string) => {
      const dungeon = read(`${slug}.json`)
      return { slug, mdtVersion: dungeon.mdtVersion, enemyCount: dungeon.enemies.length }
    }),
  }
}

/** Opens a preview dungeon from its card on the preview season's page. */
const openFromCard = async (page: import('@playwright/test').Page, id: string, slug: string) => {
  await page.goto(`./#/?season=${id}`)
  await page.locator(`section[data-season="${id}"] a[href*="#/d/${slug}"]`).click()
}

test('the menu picks the preview, and the address keeps the pick', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Season' }).selectOption('midnight-3')

  await expect(page).toHaveURL(/#\/\?season=midnight-3$/)
  await expect(page.getByRole('note')).toContainText('Season 3 — preview, not live yet')
  await expect(page.locator('section[data-season="midnight-3"] a[href*="#/d/"]')).toHaveCount(8)
})

test('a preview dungeon is announced, and leads back to its season', async ({ page }) => {
  const { id, dungeons } = preview()
  const first = dungeons[0]
  await openFromCard(page, id, first.slug)

  const banner = page.getByRole('note')
  await expect(banner).toContainText('preview, not live yet')
  await expect(banner).toContainText(`MDT dev data ${first.mdtVersion}`)

  await page.getByRole('link', { name: '←' }).click()
  await expect(page).toHaveURL(new RegExp(`#/\\?season=${id}$`))
})

test('a preview dungeon MDT has not populated says so', async ({ page }) => {
  const { id, dungeons } = preview()
  const empty = dungeons.find((d) => d.enemyCount === 0)
  test.skip(
    !empty,
    'MDT has mobs for every preview dungeon; the sentence stays covered by the jsdom tests that render real dungeons with their enemies emptied (NoMobsYet.test.tsx, DungeonGrid.test.tsx, CodexPanel.test.tsx)',
  )

  await openFromCard(page, id, empty!.slug)
  await expect(page.getByText('has no mobs for this dungeon yet')).toBeVisible()
})
