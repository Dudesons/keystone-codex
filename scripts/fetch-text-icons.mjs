// ABOUTME: Fetches the icons and names MDT's text tags stand for into text-icons.json and public/icons/.
// ABOUTME: Reads which tags exist from the installed MDT; the parsing lives in text-icons.mjs.

/**
 * MDT's text objects hold icon tags, `{spell:2825}` or `{Mage}`, and its icon picker says which ones a
 * reader is likely to meet. This resolves each to an icon and a name in every language, once, so the
 * app reads versioned files only.
 *
 *   npm run fetch:text-icons          # fill in what is missing
 *   FORCE=1 npm run fetch:text-icons  # re-fetch what MDT lists (a patch renamed a spell or changed an icon)
 *
 * The table never loses an entry: a spell MDT takes out of its picker still stands in older routes. Its
 * entry stays as it was last fetched, under FORCE too, which goes by MDT's lists: the spells of the
 * picker and the classes.
 *
 * The table is written only once everything was fetched. A spell Wowhead no longer knows is reported: it
 * keeps the entry it had, or, with none, its tag shows as text.
 */

import fs from 'node:fs'
import path from 'node:path'
import { GENERATED_DIR, MDT_PATH, PUBLIC_DIR, WOWHEAD_LOCALES, slugify } from './config.mjs'
import { buildClass, buildSpell, lacksLabel, parseClassPage, readClassNames, readPickerSpells } from './text-icons.mjs'
import { downloadTo, fetchLocales, fetchRetry, iconImage, pool } from './wowhead-fetch.mjs'
import { parseTooltip } from './wowhead-tooltip.mjs'

const FORCE = process.env.FORCE === '1'
const CONCURRENCY = 8
const TABLE = path.join(GENERATED_DIR, 'text-icons.json')
const ICON_DIR = path.join(PUBLIC_DIR, 'icons')
const LANGS = WOWHEAD_LOCALES.map((l) => l.lang)

function readModule(name) {
  const file = path.join(MDT_PATH, 'Modules', name)
  if (!fs.existsSync(file)) {
    throw new Error(`MDT file not found: ${file}\nCheck that MDT is installed, or override MDT_PATH.`)
  }
  return fs.readFileSync(file, 'utf8')
}

/** Runs a pool to its end, then throws with every failure, so that the table is not written from half a pass. */
async function all(items, worker) {
  const results = await pool(items, CONCURRENCY, worker)
  const failed = results.filter((r) => r.error !== undefined)
  if (failed.length) {
    throw new Error(`The table was not written. ${failed.length} failed:\n${failed.map((f) => `  ${JSON.stringify(f.item)}: ${f.error}`).join('\n')}`)
  }
  return results
}

/** A class's page in every language. English lives at the root of the site and takes no prefix. */
async function fetchClass([token, mdtName]) {
  const pages = []
  for (const { lang } of WOWHEAD_LOCALES) {
    const url = `https://www.wowhead.com/${lang === 'en' ? '' : `${lang}/`}${slugify(mdtName)}`
    const res = await fetchRetry(url)
    const page = res && parseClassPage(await res.text())
    if (!page) throw new Error(`no specializations at ${url}`)
    pages.push({ lang, page })
  }
  return { token, ...buildClass(token, mdtName, pages) }
}

async function main() {
  const table = fs.existsSync(TABLE) ? JSON.parse(fs.readFileSync(TABLE, 'utf8')) : { spells: {}, classes: {}, specs: {} }
  const stale = (entry) => FORCE || lacksLabel(entry, LANGS)

  const spellIds = readPickerSpells(readModule('PresetTextSpells.lua')).filter((id) => stale(table.spells[id]))
  const classNames = readClassNames(readModule('PresetTextIcons.lua'))
  const classes = Object.entries(classNames).filter(([token]) => stale(table.classes[token]))
  console.log(`Text icons: ${spellIds.length} spells and ${classes.length} classes to fetch (${LANGS.join(', ')})`)

  const gone = []
  for (const { id, entries } of await all(spellIds, async (id) => ({ id, entries: await fetchLocales('spell', id, parseTooltip) }))) {
    if (entries) table.spells[id] = buildSpell(entries)
    else gone.push(id)
  }
  for (const { token, entry, specs } of await all(classes, fetchClass)) {
    table.classes[token] = entry
    Object.assign(table.specs, specs)
  }

  const icons = [...new Set(Object.values(table).flatMap((kind) => Object.values(kind).map((entry) => entry.icon)))]
  fs.mkdirSync(ICON_DIR, { recursive: true })
  const images = await all(icons, async (icon) => ({
    icon,
    result: await downloadTo(iconImage(icon), path.join(ICON_DIR, `${icon}.jpg`), { force: FORCE }),
  }))
  const missing = images.filter((i) => i.result === 'missing')
  if (missing.length) throw new Error(`The table was not written. No image for: ${missing.map((i) => i.icon).join(', ')}`)

  // In MDT's order for the classes; ids sort themselves.
  const order = Object.keys(classNames)
  table.classes = Object.fromEntries(
    Object.entries(table.classes).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)),
  )
  fs.writeFileSync(TABLE, `${JSON.stringify(table, null, 1)}\n`, 'utf8')
  console.log(
    `  ${Object.keys(table.spells).length} spells, ${Object.keys(table.classes).length} classes, ` +
      `${Object.keys(table.specs).length} specializations; ${images.filter((i) => i.result === 'downloaded').length} images downloaded`,
  )
  const lacking = gone.filter((id) => !table.spells[id])
  const kept = gone.filter((id) => table.spells[id])
  if (lacking.length) console.log(`  Wowhead no longer knows these spells, whose tag stays as text: ${lacking.join(', ')}`)
  if (kept.length) console.log(`  Wowhead no longer knows these spells, which keep the entry they had: ${kept.join(', ')}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
