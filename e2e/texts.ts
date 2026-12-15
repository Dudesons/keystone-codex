// ABOUTME: The real MDT export of texts the text scenarios start from, and the texts and entries read out of it.
// ABOUTME: Also the page helpers those scenarios share: importing an export, copying the route back, waiting for the font.

import fs from 'node:fs'
import { expect, type Page } from '@playwright/test'
import type { LuaTable } from '../src/lib/mdt/cbor'
import { isTextObject, luaToObjects, type MdtText } from '../src/lib/mdt/objects'
import { decodeMdtString } from '../src/lib/mdt/string'

/** A real MDT export carrying a styled text, a text in the default style and a plain note. None of its texts holds a tag. */
export const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-text.txt', 'utf8').trim()
export const TABLE = decodeMdtString(EXPORT).table

/** The export's own dungeon, by the index MDT stored. */
export const SLUG = (() => {
  const mdtIndex = Number((TABLE.get('value') as LuaTable).get('currentDungeonIdx'))
  const dungeons: { slug: string; mdtIndex: number }[] = JSON.parse(
    fs.readFileSync('src/data/generated/dungeons.json', 'utf8'),
  )
  return dungeons.find((d) => d.mdtIndex === mdtIndex)!.slug
})()

/** The texts as the map lists them, and which one is the styled text: the one with a background. */
export const textsOf = (table: LuaTable) => luaToObjects(table).filter(isTextObject)
export const TEXTS = textsOf(TABLE)
/** The text the scenarios write into: the one with a background. */
export const STYLED = TEXTS.findIndex((t) => t.style.background)
export const entryOf = (table: LuaTable, text: MdtText) =>
  (table.get('objects') as LuaTable).get(text.from!) as LuaTable
export const dOf = (entry: LuaTable) => entry.get('d') as LuaTable

export const textAt = (page: Page, index: number) => page.getByTestId(`map-text-${index}`)

/** Opens the dungeon's route page and imports `mdt` into it. */
export async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

/** The MDT string the Copy button puts on the clipboard, once it has replaced whatever was there. */
export async function copiedMdt(page: Page) {
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^!/)
  return page.evaluate(() => navigator.clipboard.readText())
}

/** The bundled font, in use: until it loads, a text is measured in the one that stands in for it. */
export const fontLoaded = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Archivo Narrow' && f.status === 'loaded'),
      ),
    )
    .toBe(true)
