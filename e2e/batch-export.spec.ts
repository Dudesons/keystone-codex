// ABOUTME: Several routes copied as one MDT string in a real browser: ticked across dungeons a real MDT
// ABOUTME: batch filled, read back by a second browser's import list, and copied by touch on a phone.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { newParticipant } from './fixtures'

const BATCH = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-batch.txt', 'utf8').trim()
const PAGE = 'murder-row'
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }
/** Written to the clipboard before a copy, so a lagging write cannot pass for the copy's own. */
const BEFORE = 'nothing copied yet'

const exportList = (page: Page) => page.getByRole('dialog', { name: 'Copy several routes' })
const importList = (page: Page) => page.getByRole('dialog', { name: 'Import routes' })

/** The real batch imported whole on Murder Row: three dungeons' lists filled, `batch route 1` open. */
async function fillFromBatch(page: Page) {
  await page.goto(`./#/d/${PAGE}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(BATCH)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await importList(page).getByRole('button', { name: 'Import (8)' }).click()
  await expect(page.getByTestId('import-report')).toBeVisible()
  await page.evaluate((text) => navigator.clipboard.writeText(text), BEFORE)
}

/** The clipboard once the copy has replaced what `fillFromBatch` left there. */
async function copied(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).not.toBe(BEFORE)
  return page.evaluate(() => navigator.clipboard.readText())
}

test('routes ticked in two dungeons leave as one string a second browser imports', async ({ page, browser }) => {
  await fillFromBatch(page)
  await page.getByRole('button', { name: 'Copy several…' }).click()
  const list = exportList(page)
  await expect(list.getByRole('checkbox', { name: /^batch route 1 ·/ })).toBeChecked()
  await expect(list.getByRole('checkbox', { name: /^batch route 2 ·/ })).not.toBeChecked()
  await list.getByRole('checkbox', { name: 'The Blinding Vale (0/2)' }).check()
  await expect(list.getByRole('checkbox', { name: 'The Blinding Vale (2/2)' })).toBeChecked()
  await list.getByRole('button', { name: 'Copy (3)' }).click()
  await expect(list).toHaveCount(0)
  await expect(page.getByText('3 routes copied as one MDT string.', { exact: false })).toBeVisible()
  const exported = await copied(page)

  const context = await newParticipant(browser)
  const second = await context.newPage()
  await second.goto(`./#/d/${PAGE}/route`)
  await second.getByPlaceholder('Paste an MDT string here').fill(exported)
  await second.getByRole('button', { name: 'Import', exact: true }).click()
  const incoming = importList(second)
  await expect(incoming.getByText('This string holds 3 routes. Pick the ones to import.')).toBeVisible()
  await expect(incoming.getByRole('heading', { level: 3 })).toHaveText(['Murder Row', 'The Blinding Vale'])
  for (const name of ['batch route 1', 'batch route 7', 'batch route 8']) {
    await expect(incoming.getByRole('checkbox', { name: new RegExp(`^${name} ·`) })).toBeChecked()
  }
  await context.close()
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the list fits the screen and copies by touch', async ({ page }) => {
    await fillFromBatch(page)
    const button = page.getByRole('button', { name: 'Copy several…' })
    const bounds = (await button.boundingBox())!
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(375)
    await button.tap()
    const list = exportList(page)
    const box = (await list.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    await list.getByRole('checkbox', { name: /^batch route 5 ·/ }).tap()
    const copy = list.getByRole('button', { name: 'Copy (2)' })
    await expect(copy).toBeInViewport()
    await copy.tap()
    const exported = await copied(page)
    expect(exported.startsWith('!~MDT2~')).toBe(true)
  })
})
