// ABOUTME: Builds the table of the icons MDT's text tags stand for: the picker's spells, the classes, their specs.
// ABOUTME: Pure functions over MDT's Lua and Wowhead's answers; fetch-text-icons.mjs does the reading and writing.

import { parseTableAt, toPlain } from './lua-table.mjs'

/** The table a Lua file assigns, found by the words that open the assignment. */
function assignedTable(lua, opening) {
  const at = lua.indexOf(opening)
  if (at === -1) throw new Error(`MDT's file no longer holds "${opening}": the icon tags' source has changed shape.`)
  return toPlain(parseTableAt(lua, at).value)
}

/** The spells MDT's icon picker offers (`Modules/PresetTextSpells.lua`). */
export const readPickerSpells = (lua) => assignedTable(lua, 'MDT.presetTextSpells = {').map((spell) => spell.id)

/**
 * The classes a tag can name, `{ deathknight: 'Death Knight', … }` (`Modules/PresetTextIcons.lua`). The
 * key is MDT's token in lower case, which ends the name of the class's icon.
 */
export const readClassNames = (lua) =>
  Object.fromEntries(
    Object.entries(assignedTable(lua, 'local ENGLISH_CLASS_NAMES = {')).map(([token, name]) => [token.toLowerCase(), name]),
  )

/** One row of a class page's *Specs* list, in Wowhead's markup as the page's script holds it. */
const SPEC = /\[li\]\[icon name=([\w-]+)\]\[url=[^\]]*spells=-12\.\d+\.(\d+)\]([^[]+)\[\\\/url\]\[\\\/icon\]\[\\\/li\]/g
/** The list whole. The page links a specialization elsewhere too, at times with another icon. */
const SPEC_LIST = new RegExp(`\\[ul\\]((?:${SPEC.source})+)\\[\\\\/ul\\]`)
const PAGE_INFO = /g_pageInfo\s*=\s*(\{[^}]*\})/

/** A class's page on Wowhead: its name, and its specializations in the page's order. */
export function parseClassPage(html) {
  const info = PAGE_INFO.exec(html)
  const list = SPEC_LIST.exec(html)
  if (!info || !list) return null
  return {
    name: JSON.parse(info[1]).name,
    specs: [...list[1].matchAll(SPEC)].map(([, icon, id, name]) => ({
      id: Number(id),
      icon,
      // The markup stands inside a JavaScript string, accents escaped.
      name: JSON.parse(`"${name}"`),
    })),
  }
}

const names = (entries) => Object.fromEntries(entries.map(([lang, name]) => [lang, { name }]))

/** A spell's entry from its tooltips, the base language first. A language Wowhead lacks is left out. */
export const buildSpell = (entries) => ({
  icon: entries[0].tooltip.icon,
  text: names(entries.filter((e) => e.tooltip).map((e) => [e.lang, e.tooltip.name])),
})

/**
 * A class's entry and its specializations', from its page in every language, the base first.
 *
 * MDT's English name is the one a tag carries, so a page that names another class was not the right
 * page. The languages must list the same specializations with the same icons, since each takes its
 * name from the same row.
 */
export function buildClass(token, mdtName, pages) {
  const [base, ...others] = pages
  if (base.page.name !== mdtName) throw new Error(`MDT calls a class "${mdtName}", its page "${base.page.name}".`)
  const rows = (page) => page.specs.map((s) => `${s.id}:${s.icon}`).join()
  for (const { lang, page } of others) {
    if (rows(page) !== rows(base.page)) throw new Error(`The specializations of ${token} differ in ${lang}.`)
  }
  return {
    entry: { icon: `classicon_${token}`, text: names(pages.map(({ lang, page }) => [lang, page.name])) },
    specs: Object.fromEntries(
      base.page.specs.map((spec, i) => [
        spec.id,
        { class: token, icon: spec.icon, text: names(pages.map(({ lang, page }) => [lang, page.specs[i].name])) },
      ]),
    ),
  }
}

/** Whether an entry has to be fetched: it is not there, or a configured language is missing from it. */
export const lacksLabel = (entry, langs) => langs.some((lang) => !entry?.text?.[lang])
