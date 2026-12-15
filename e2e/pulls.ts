// ABOUTME: Reads the route panel's pull rows as a reader sees them, for the scenarios that edit pulls.
// ABOUTME: Holds the real export those scenarios start from, and how it is pasted in.

import fs from 'node:fs'
import type { Page } from '@playwright/test'

/** The real export, an Altar of Fangs route of 15 pulls (`codec.test.ts` pins both facts). */
export const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export.txt', 'utf8').trim()
export const SLUG = 'altar-of-fangs'
export const PULLS = 15
export const EMPTY = 'empty — click a pack on the map'

export const rows = (page: Page) => page.locator('[data-pull-row]')
/** Every row as a reader sees it: its mobs, its forces, its health. */
export const rowTexts = (page: Page) => rows(page).allInnerTexts()
/** The forces a row adds, read from its `+N · P%`. */
export async function forcesOf(page: Page, row: number) {
  const text = await rows(page).nth(row).innerText()
  return Number(text.match(/\+(\d+) ·/)![1])
}

/**
 * What each row says about its pull, in a form an MDT string keeps: its mob groups in any order,
 * its forces and its health. The string groups a pull's clones by mob index, so a route read back
 * from it lists a pull's mobs in that order, whatever order the session showed them in.
 */
export const pullsAsRead = (page: Page) =>
  rows(page).evaluateAll((items) =>
    items.map((li) => {
      const [, mobs, forces] = [...li.querySelector('div')!.querySelectorAll(':scope > span')].map(
        (span) => span.textContent ?? '',
      )
      const health = li.querySelector('[data-testid="pull-health"]')?.textContent ?? ''
      return { mobs: mobs.split(', ').sort(), forces, health }
    }),
  )

export async function importString(page: Page, mdt: string) {
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}
