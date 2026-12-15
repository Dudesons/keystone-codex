// ABOUTME: Tests how the icon tags' table is built, from MDT's own files and from captured Wowhead pages.
// ABOUTME: And that the committed table covers every tag MDT's picker can insert, image included.

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildClass, buildSpell, lacksLabel, parseClassPage, readClassNames, readPickerSpells } from './text-icons.mjs'
import { parseTooltip } from './wowhead-tooltip.mjs'

const read = (path) => fs.readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

const spellsLua = read('./__fixtures__/PresetTextSpells.lua')
const iconsLua = read('./__fixtures__/PresetTextIcons.lua')
const hunterEn = parseClassPage(read('./__fixtures__/wowhead/class-hunter.en.html'))
const hunterFr = parseClassPage(read('./__fixtures__/wowhead/class-hunter.fr.html'))
const pages = [
  { lang: 'en', page: hunterEn },
  { lang: 'fr', page: hunterFr },
]

describe("MDT's own lists", () => {
  it("reads every spell of the picker, in MDT's order", () => {
    const ids = readPickerSpells(spellsLua)
    expect(ids).toHaveLength(214)
    expect(ids.slice(0, 3)).toEqual([2825, 32182, 80353])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('reads the thirteen classes by the name a tag carries', () => {
    const classes = readClassNames(iconsLua)
    expect(Object.keys(classes)).toHaveLength(13)
    expect(classes.deathknight).toBe('Death Knight')
    expect(classes.mage).toBe('Mage')
  })

  it('says so when MDT no longer writes the list where it is looked for', () => {
    expect(() => readPickerSpells(iconsLua)).toThrow(/presetTextSpells/)
  })
})

describe('a class page', () => {
  it('gives the class its name and its specializations their id, icon and name', () => {
    expect(hunterEn).toEqual({
      name: 'Hunter',
      specs: [
        { id: 253, icon: 'ability_hunter_bestialdiscipline', name: 'Beast Mastery' },
        { id: 254, icon: 'ability_hunter_focusedaim', name: 'Marksmanship' },
        { id: 255, icon: 'ability_hunter_camouflage', name: 'Survival' },
      ],
    })
  })

  it('reads the list alone: the French page links Beast Mastery again, with another icon', () => {
    expect(read('./__fixtures__/wowhead/class-hunter.fr.html')).toContain('ability_hunter_beasttaming')
    expect(hunterFr).toEqual({
      name: 'Chasseur',
      specs: [
        { id: 253, icon: 'ability_hunter_bestialdiscipline', name: 'Maîtrise des bêtes' },
        { id: 254, icon: 'ability_hunter_focusedaim', name: 'Précision' },
        { id: 255, icon: 'ability_hunter_camouflage', name: 'Survie' },
      ],
    })
  })

  it('answers null for a page that holds no such list', () => {
    expect(parseClassPage('<html></html>')).toBeNull()
  })
})

describe('an entry of the table', () => {
  it('gives a class the icon MDT names, and each specialization its class', () => {
    const { entry, specs } = buildClass('hunter', 'Hunter', pages)
    expect(entry).toEqual({ icon: 'classicon_hunter', text: { en: { name: 'Hunter' }, fr: { name: 'Chasseur' } } })
    expect(Object.keys(specs)).toEqual(['253', '254', '255'])
    expect(specs[254]).toEqual({
      class: 'hunter',
      icon: 'ability_hunter_focusedaim',
      text: { en: { name: 'Marksmanship' }, fr: { name: 'Précision' } },
    })
  })

  it('refuses a page that names another class than MDT', () => {
    expect(() => buildClass('mage', 'Mage', pages)).toThrow(/Mage.*Hunter/)
  })

  it('refuses languages that disagree on the specializations', () => {
    const short = { ...hunterFr, specs: hunterFr.specs.slice(1) }
    expect(() => buildClass('hunter', 'Hunter', [pages[0], { lang: 'fr', page: short }])).toThrow(/hunter.*fr/)
  })

  it("keeps a spell's icon and names, and drops the rest of its tooltip", () => {
    const tooltip = (lang) => parseTooltip(JSON.parse(read(`./__fixtures__/wowhead/dismember.${lang}.json`)))
    const entries = [
      { lang: 'en', tooltip: tooltip('en') },
      { lang: 'fr', tooltip: tooltip('fr') },
    ]
    const spell = { icon: 'ability_criticalstrike', text: { en: { name: 'Dismember' }, fr: { name: 'Démembrer' } } }
    expect(buildSpell(entries)).toEqual(spell)
    expect(buildSpell([entries[0], { lang: 'fr', tooltip: null }])).toEqual({ ...spell, text: { en: spell.text.en } })
  })

  it('is fetched again only when it lacks a language', () => {
    expect(lacksLabel(undefined, ['en', 'fr'])).toBe(true)
    expect(lacksLabel({ text: { en: { name: 'a' } } }, ['en', 'fr'])).toBe(true)
    expect(lacksLabel({ text: { en: { name: 'a' }, fr: { name: 'b' } } }, ['en', 'fr'])).toBe(false)
  })
})

describe('the committed table', () => {
  const table = JSON.parse(read('../src/data/generated/text-icons.json'))
  const LANGS = ['en', 'fr']

  it('holds every spell of the picker and every class, in both languages', () => {
    expect(readPickerSpells(spellsLua).filter((id) => lacksLabel(table.spells[id], LANGS))).toEqual([])
    expect(Object.keys(readClassNames(iconsLua)).filter((token) => lacksLabel(table.classes[token], LANGS))).toEqual([])
  })

  it('gives every class its specializations, each in both languages', () => {
    const specs = Object.values(table.specs)
    expect(specs.filter((spec) => lacksLabel(spec, LANGS) || !table.classes[spec.class])).toEqual([])
    expect(Object.keys(table.classes).filter((token) => !specs.some((spec) => spec.class === token))).toEqual([])
  })

  it('names only icons the repository holds', () => {
    const icons = Object.values(table).flatMap((kind) => Object.values(kind).map((entry) => entry.icon))
    const held = new Set(fs.readdirSync(fileURLToPath(new URL('../public/icons', import.meta.url))))
    expect(icons.filter((icon) => !held.has(`${icon}.jpg`))).toEqual([])
  })
})
