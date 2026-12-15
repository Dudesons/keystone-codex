# MDT's inline icon tags drawn in text objects — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** a text object that holds `{skull}`, `{tank}`, `{Mage}`, `{spec:62}` or `{spell:2825}` shows
the icon in its line of text, as it does in game.

**Architecture:** `parseTextRuns` splits each tag into a run of its own, keeping the tag's words.
`readIconTag` ports MDT's rules and says what a tag stands for. `TextIcon` draws it: markers and roles
as glyphs, a spell of the open dungeon from its loaded label, the rest from a generated table that is
imported only when a text needs it. A new script builds that table from MDT's own lists and Wowhead.

**Tech Stack:** TypeScript, React 19, Vitest 4 (node and jsdom), Playwright 1.62 (Chromium), node
scripts.

**Spec:** [`docs/plans/2026-12-15-text-icon-tags-design.md`](2026-12-15-text-icon-tags-design.md).
Read it first: it carries the decisions and their reasons, and this plan does not repeat them.

## Global Constraints

- Read `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/testing/SKILL.md` and
  `.claude/skills/i18n/SKILL.md` before touching what they cover.
- TDD: every test is watched failing before the code that makes it pass.
- Pristine output: run Vitest with `--reporter=verbose`, since its default reporter hides the console
  output of tests that pass.
- Every code file starts with two `ABOUTME: ` lines. Comments describe the code as it is, never its
  history.
- Code, comments, commits and docs in English. An interface string goes into both `en.ts` and `fr.ts`.
- **No game term is typed by hand:** spell, class and specialization names come from the generated
  table.
- **No icon name is guessed.** Each comes from MDT's source or from Wowhead.
- Commit style: imperative subject, no `feat:` prefix, a body saying why. The last line is
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Stage files by name, never with `-u` or `-A`. `--no-verify` and its variants are forbidden.
- Shell on this Windows machine: prefix node, npm and npx with
  `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied. One action per Bash call.
- **Do not edit** `src/lib/mdt/useRouteDoc.ts`, `src/components/map/DungeonMap.tsx`,
  `src/components/map/ObjectLayer.tsx`, `src/components/map/NoteLayer.tsx` or
  `e2e/text-objects.spec.ts`: other branches do. In `TextLayer.tsx`, touch only the runs.
- The e2e ports are fixed and shared with other worktrees: a taken port is not a test failure. Wait
  and retry; never stop a process you did not start.

## Files

| File | Change | Task |
| --- | --- | --- |
| `scripts/wowhead-fetch.mjs` | Create: the fetching shared by both asset scripts | 1 |
| `scripts/fetch-assets.mjs` | Modify: import it | 1 |
| `scripts/text-icons.mjs`, `text-icons.test.mjs` | Create: parse MDT's lists and a class page, build entries | 1 |
| `scripts/fetch-text-icons.mjs` | Create: the job | 1 |
| `scripts/__fixtures__/PresetTextSpells.lua`, `PresetTextIcons.lua` | Create: MDT's files, verbatim | 1 |
| `scripts/__fixtures__/wowhead/class-hunter.{en,fr}.html`, `README.md` | Create: the lines the parser reads | 1 |
| `package.json` | Modify: `fetch:text-icons`, and `data` runs it | 1 |
| `src/data/generated/text-icons.json`, `public/icons/*.jpg` | Generate and commit | 2 |
| `src/lib/mdt/textRuns.ts`, `textRuns.test.ts` | Modify: a tag is a run of its own | 3 |
| `src/lib/i18n/dictionaries.ts`, `context.tsx` | Create, Modify: the dictionaries, readable without React | 3 |
| `src/lib/mdt/iconTags.ts`, `iconTags.test.ts` | Create: MDT's rules | 3 |
| `src/lib/textIcons.ts`, `textIcons.test.ts` | Create: the table, loaded on demand, and its lookup | 4 |
| `src/components/map/RoleGlyph.tsx`, `TextIcon.tsx` | Create: the drawing | 4 |
| `src/components/map/MarkerGlyph.tsx`, `TextLayer.tsx`, `TextLayer.test.tsx` | Modify | 4 |
| `src/lib/i18n/en.ts`, `fr.ts` | Modify: the three role names | 4 |
| `src/lib/mdt/__fixtures__/real-export-icons.txt`, `README.md`, `codec.test.ts` | Create, Modify | 5 |
| `e2e/text-icons.spec.ts` | Create | 5 |
| `README.md`, `NOTICE.md`, `AGENTS.md`, four skills | Modify | 6 |

---

### Task 1: Build the icon table's script

**Interfaces produced:**

```js
// scripts/wowhead-fetch.mjs
export async function pool(items, size, worker)             // as in fetch-assets.mjs today
export async function fetchRetry(url, init, attempts = 3)   // idem
export async function fetchLocales(kind, id, parse)         // [{ lang, tooltip }] or null
export async function downloadTo(url, dest, { force })      // 'cached' | 'missing' | 'downloaded'
export const iconImage = (icon) => string                   // the 56 px image's address

// scripts/text-icons.mjs
export const readPickerSpells = (lua) => number[]
export const readClassNames = (lua) => ({ [token]: englishName })   // { deathknight: 'Death Knight', … }
export function parseClassPage(html)  // { name, specs: [{ id, icon, name }] } or null
export function buildSpell(entries)   // { icon, text: { en: { name }, fr: { name } } }
export function buildClass(token, mdtName, pages)  // { entry, specs: { [id]: { class, icon, text } } }
export const lacksLabel = (entry, langs) => boolean
```

- [ ] **Step 1: Commit the real artefacts as fixtures.** The controller supplies them: the two Lua
  files from the installed MDT 6.3.37, and the lines of Wowhead's hunter page in both languages that
  hold `g_pageInfo` or a link to a specialization, nothing else cut from them. In
  `scripts/__fixtures__/wowhead/README.md`, add:

```markdown
## The class page

`class-hunter.{en,fr}.html` hold the lines of `wowhead.com/hunter` and `wowhead.com/fr/hunter` that
name the class (`g_pageInfo`) or link one of its specializations (`spells=-12.<class>.<spec>`), each
line verbatim and the rest of the page left out: a page weighs over a megabyte. They feed
`parseClassPage` (`scripts/text-icons.mjs`).

The French page is the one that matters. Its introduction links *Beast Mastery* again, with another
icon (`ability_hunter_beasttaming`), so only the *Specs* list may be read.
```

- [ ] **Step 2: Write the failing tests** in `scripts/text-icons.test.mjs`.

```js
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
```

- [ ] **Step 3: Watch them fail:** `npx vitest run --project app scripts/text-icons.test.mjs` →
  "Cannot find module './text-icons.mjs'".

- [ ] **Step 4: Write `scripts/text-icons.mjs`.**

```js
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
```

- [ ] **Step 5: Watch them pass,** then move the shared plumbing. Create `scripts/wowhead-fetch.mjs` with
  `pool`, `fetchRetry`, `fetchTooltip` (kept private) and `fetchLocales` moved as they stand, comments
  included, from `fetch-assets.mjs`; `downloadTo` taking `{ force }` in place of the module's `FORCE`;
  and:

```js
/** A spell's icon at 56 px, the size every icon of the codex is kept at. */
export const iconImage = (icon) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`
```

  `fetch-assets.mjs` imports them and behaves as before. Its header reads:

```js
// ABOUTME: Fetching from Wowhead: retries, a pool of workers, one tooltip per language, an image to disk.
// ABOUTME: Shared by fetch-assets.mjs and fetch-text-icons.mjs, which run their jobs at import.
```

- [ ] **Step 6: Write `scripts/fetch-text-icons.mjs`.**

```js
// ABOUTME: Fetches the icons and names MDT's text tags stand for into text-icons.json and public/icons/.
// ABOUTME: Reads which tags exist from the installed MDT; the parsing lives in text-icons.mjs.

/**
 * MDT's text objects hold icon tags, `{spell:2825}` or `{Mage}`, and its icon picker says which ones a
 * reader is likely to meet. This resolves each to an icon and a name in every language, once, so the
 * app reads versioned files only.
 *
 *   npm run fetch:text-icons          # fill in what is missing
 *   FORCE=1 npm run fetch:text-icons  # re-fetch everything (a patch renamed a spell or changed an icon)
 *
 * The table never loses an entry: a spell MDT takes out of its picker still stands in older routes.
 * Nothing is written unless everything was fetched. A spell Wowhead no longer knows is reported, and
 * its tag shows as text.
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

/** Runs a pool and stops on the first failure, so that nothing is written from half a pass. */
async function all(items, worker) {
  const results = await pool(items, CONCURRENCY, worker)
  const failed = results.filter((r) => r.error !== undefined)
  if (failed.length) {
    throw new Error(`Nothing was written. ${failed.length} failed:\n${failed.map((f) => `  ${JSON.stringify(f.item)}: ${f.error}`).join('\n')}`)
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
  const classes = Object.entries(readClassNames(readModule('PresetTextIcons.lua'))).filter(([token]) => stale(table.classes[token]))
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
  if (missing.length) throw new Error(`Nothing was written. No image for: ${missing.map((i) => i.icon).join(', ')}`)

  // In MDT's order for the classes; ids sort themselves.
  const order = Object.keys(readClassNames(readModule('PresetTextIcons.lua')))
  table.classes = Object.fromEntries(
    Object.entries(table.classes).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)),
  )
  fs.writeFileSync(TABLE, `${JSON.stringify(table, null, 1)}\n`, 'utf8')
  console.log(
    `  ${Object.keys(table.spells).length} spells, ${Object.keys(table.classes).length} classes, ` +
      `${Object.keys(table.specs).length} specializations; ${images.filter((i) => i.result === 'downloaded').length} images downloaded`,
  )
  if (gone.length) console.log(`  Wowhead no longer knows these spells, whose tag stays as text: ${gone.join(', ')}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
```

- [ ] **Step 7: Add the npm scripts:** `"fetch:text-icons": "node scripts/fetch-text-icons.mjs"`, and `data`
  becomes `npm run extract && npm run build:maps && npm run fetch:assets && npm run fetch:text-icons && npm run scaffold`.
- [ ] **Step 8: Check nothing moved:** `node --check` on the three scripts, then
  `npx vitest run --project app scripts`. Do **not** run the fetching scripts: the controller does.
- [ ] **Step 9: Commit,** staging each file by name: "Build the table of the icons MDT's text tags name".

### Task 2: Generate the table and its images (controller)

- [ ] **Step 1:** `npm run fetch:text-icons`. Expect 214 spells, 13 classes, 40 specializations and 205
  images. Anything else is investigated before going on.
- [ ] **Step 2:** run it again: 0 to fetch, no file changed. Then `npm run fetch:assets`: 0 spells and 0
  creatures to fetch, and no change in `git status`, which proves Task 1's move of the plumbing.
- [ ] **Step 3: Add the test of the committed table** to `scripts/text-icons.test.mjs`. Watched failing
  by running it with the file renamed aside.

```js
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
```

- [ ] **Step 4: Commit** the JSON, the test and `public/icons` (that folder by name: only new images are
  in it).

### Task 3: Read the tags

**Interfaces produced:**

```ts
// textRuns.ts
export interface TextRun { text: string; color?: string; tag?: string }

// i18n/dictionaries.ts
export const DICTIONARIES: { en: …; fr: … }

// mdt/iconTags.ts
export type Role = 'tank' | 'healer' | 'dps'
export type IconTag =
  | { kind: 'marker'; marker: RaidMarker }
  | { kind: 'role'; role: Role }
  | { kind: 'spell' | 'spec'; id: number }
  | { kind: 'name'; name: string }
export function readIconTag(tag: string): IconTag | null
```

- [ ] **Step 1: Change the run tests first.** In `textRuns.test.ts`, the line expecting
  `'{skull} first {spell:1234}'` back as one run leaves the "stays as written" test, and a new one
  says:

```ts
  it('makes each icon tag a run of its own, which keeps the tag as it is written', () => {
    expect(parseTextRuns('{skull} first {spell:1234}')).toEqual([
      { text: '{skull}', tag: 'skull' },
      { text: ' first ' },
      { text: '{spell:1234}', tag: 'spell:1234' },
    ])
    expect(parseTextRuns('|cffff0000on {Death Knight}|r{x}')).toEqual([
      { text: 'on ', color: 'ff0000' },
      { text: '{Death Knight}', color: 'ff0000', tag: 'Death Knight' },
      { text: '{x}', tag: 'x' },
    ])
  })

  it('leaves as text what MDT does not take for a tag', () => {
    expect(parseTextRuns('a { b } c {}')).toEqual([{ text: 'a ' }, { text: '{ b }', tag: ' b ' }, { text: ' c {}' }])
    expect(parseTextRuns('{skull and }')).toEqual([{ text: '{skull and }', tag: 'skull and ' }])
    expect(parseTextRuns('{{skull}}')).toEqual([{ text: '{' }, { text: '{skull}', tag: 'skull' }, { text: '}' }])
    expect(parseTextRuns('{skull')).toEqual([{ text: '{skull' }])
    expect(parseTextRuns('{sk|cffff0000ull|r}')).toEqual([{ text: '{sk' }, { text: 'ull', color: 'ff0000' }, { text: '}' }])
  })
```

  `hasVisibleText('{skull}')` is already tested and must stay true.

- [ ] **Step 2: Watch them fail, then change `textRuns.ts`:** the interface gains

```ts
  /** What stands between the braces, when the run is one icon tag. `text` then holds the whole tag. */
  tag?: string
```

  the expression becomes

```ts
/**
 * In order: a colour code, its alpha skipped; the end of a colour; an escaped pipe; an icon tag;
 * anything up to the next pipe or brace; a lone pipe or brace, which is text.
 */
const TOKEN = /\|c[0-9a-fA-F]{2}([0-9a-fA-F]{6})|(\|r)|(\|\|)|\{([^{}|]+)\}|[^|{]+|[|{]/g
```

  and the loop pushes a tag as a run that nothing joins:

```ts
  for (const [token, opened, closed, pipe, tag] of text.matchAll(TOKEN)) {
    if (opened) color = opened.toLowerCase()
    else if (closed) color = undefined
    else if (tag) runs.push(color ? { text: token, color, tag } : { text: token, tag })
    else {
      const shown = pipe ? '|' : token
      const last = runs[runs.length - 1]
      if (last && last.color === color && !last.tag) last.text += shown
      else runs.push(color ? { text: shown, color } : { text: shown })
    }
  }
```

  The doc comment of `parseTextRuns` says that a tag is a run of its own (`:110-113`), that its words
  stay in `text`, and that `readIconTag` says what it stands for. That of `hasVisibleText` adds that a
  tag alone shows, since it is text.

- [ ] **Step 3: Move the dictionaries.** `src/lib/i18n/dictionaries.ts` exports
  `export const DICTIONARIES = { en, fr } as const` with its two ABOUTME lines; `context.tsx` imports it. In
  `.claude/skills/i18n/SKILL.md`, the file table gains a row for it, and step 3 of *Adding a language*
  names it in place of `context.tsx`.

- [ ] **Step 4: Write the failing tests** in `src/lib/mdt/iconTags.test.ts`.

```ts
// ABOUTME: Tests which icon a text object's tag stands for, against the rules of MDT's `renderTag`.
// ABOUTME: `Modules/PresetTextIcons.lua:220-250` in MDT, read at ptr-12.2.

import { describe, expect, it } from 'vitest'
import { readIconTag } from './iconTags'

describe('readIconTag', () => {
  it.each([
    ['star', 1], ['circle', 2], ['diamond', 3], ['triangle', 4], ['moon', 5], ['square', 6], ['cross', 7], ['skull', 8],
  ])('reads the marker %s by name, whatever its case, and by number', (name, marker) => {
    expect(readIconTag(name)).toEqual({ kind: 'marker', marker })
    expect(readIconTag(name.toUpperCase())).toEqual({ kind: 'marker', marker })
    expect(readIconTag(`rt${marker}`)).toEqual({ kind: 'marker', marker })
  })

  it('reads {x} as the cross, and a marker by its French name', () => {
    expect(readIconTag('x')).toEqual({ kind: 'marker', marker: 7 })
    expect(readIconTag('Crâne')).toEqual({ kind: 'marker', marker: 8 })
    expect(readIconTag('étoile')).toEqual({ kind: 'marker', marker: 1 })
  })

  it.each(['tank', 'healer', 'dps'] as const)('reads the role %s', (role) => {
    expect(readIconTag(role)).toEqual({ kind: 'role', role })
    expect(readIconTag(role.toUpperCase())).toEqual({ kind: 'role', role })
  })

  it('reads a spell, whose size is ignored, and a specialization, which takes none', () => {
    expect(readIconTag('spell:2825')).toEqual({ kind: 'spell', id: 2825 })
    expect(readIconTag('Spell:2825:40')).toEqual({ kind: 'spell', id: 2825 })
    expect(readIconTag('spec:62')).toEqual({ kind: 'spec', id: 62 })
    expect(readIconTag('spec:62:40')).toBeNull()
  })

  it('refuses an id the game would refuse', () => {
    expect(readIconTag('spell:2147483647')).toEqual({ kind: 'spell', id: 2147483647 })
    for (const id of ['', '0', '2147483648', '12345678901', 'abc', '-5']) {
      expect(readIconTag(`spell:${id}`)).toBeNull()
      expect(readIconTag(`spec:${id}`)).toBeNull()
    }
    expect(readIconTag('spell')).toBeNull()
    expect(readIconTag('spec:1e9')).toBeNull()
  })

  it('hands back any other word as a name, in lower case: only the table knows the classes', () => {
    expect(readIconTag('Death Knight')).toEqual({ kind: 'name', name: 'death knight' })
    expect(readIconTag('Démoniste')).toEqual({ kind: 'name', name: 'démoniste' })
    expect(readIconTag('Mage:')).toEqual({ kind: 'name', name: 'mage' })
  })

  it('draws nothing for a texture file, a word with an argument, or no name at all', () => {
    expect(readIconTag('icon:134400')).toBeNull()
    expect(readIconTag('skull:2')).toBeNull()
    expect(readIconTag(':skull')).toBeNull()
  })
})
```

- [ ] **Step 5: Watch them fail, then write `src/lib/mdt/iconTags.ts`.**

```ts
// ABOUTME: What an icon tag in an MDT text object stands for: a marker, a role, a spell, a spec or a class name.
// ABOUTME: The rules are MDT's own; whether the app has an icon for it is for TextIcon to say.

import { DICTIONARIES } from '../i18n/dictionaries'
import { LOCALES } from '../i18n/locales'
import { RAID_MARKERS, type RaidMarker } from './markers'

const ROLES = ['tank', 'healer', 'dps'] as const
export type Role = (typeof ROLES)[number]

export type IconTag =
  | { kind: 'marker'; marker: RaidMarker }
  | { kind: 'role'; role: Role }
  | { kind: 'spell' | 'spec'; id: number }
  /** Any other word, in lower case: a class, if the table of `textIcons.ts` knows it. */
  | { kind: 'name'; name: string }

/**
 * Every word that names a marker. MDT takes the English name and the client's; here each language
 * of the site counts for every reader, so a tag reads the same on both sides of a session.
 */
const MARKERS = new Map<string, RaidMarker>([
  ...RAID_MARKERS.flatMap(({ marker, name }): [string, RaidMarker][] => [
    [`rt${marker}`, marker],
    [name, marker],
    ...LOCALES.map((locale): [string, RaidMarker] => [DICTIONARIES[locale][`marker.${name}`].toLowerCase(), marker]),
  ]),
  ['x', 7],
])

const MAX_ID = 2147483647

/** An id the game would accept (`parseId`, `Modules/PresetTextIcons.lua:114-120`). */
function parseId(text: string | undefined): number | null {
  if (!text || !/^\d{1,10}$/.test(text)) return null
  const id = Number(text)
  return id > 0 && id <= MAX_ID ? id : null
}

/**
 * What a tag stands for, from the characters between its braces, or null for one that stays as it is
 * written. Follows `renderTag` (`Modules/PresetTextIcons.lua:220-250`): the name ends at the first
 * colon, and a spell's id at the first character that is no digit, which is how a size is ignored.
 *
 * `{icon:ID}` names a texture by its game file id, which only the game's files can resolve.
 */
export function readIconTag(tag: string): IconTag | null {
  const colon = tag.indexOf(':')
  const name = (colon === -1 ? tag : tag.slice(0, colon)).toLowerCase()
  const argument = colon === -1 ? '' : tag.slice(colon + 1)
  if (name === 'spell' || name === 'spec') {
    const id = parseId(name === 'spell' ? /^\d+/.exec(argument)?.[0] : argument)
    return id === null ? null : { kind: name, id }
  }
  if (!name || argument || name === 'icon') return null
  const role = ROLES.find((r) => r === name)
  if (role) return { kind: 'role', role }
  const marker = MARKERS.get(name)
  return marker ? { kind: 'marker', marker } : { kind: 'name', name }
}
```

- [ ] **Step 6:** `npx vitest run --project app src/lib --reporter=verbose` and `npm run typecheck`. The
  `TextLayer` test on `{skull}` still passes: nothing draws a tag yet.
- [ ] **Step 7: Commit:** "Read the icon tags of MDT's text objects".

### Task 4: Draw them

**Interfaces consumed:** Task 2's JSON, Task 3's `TextRun.tag` and `readIconTag`.

**Interfaces produced:**

```ts
// textIcons.ts
export interface TextIconTable { spells: …; classes: …; specs: … }
export function loadTextIcons(): Promise<TextIconTable | null>
export type TableTag = Exclude<IconTag, { kind: 'marker' | 'role' }>
export function findTextIcon(table: TextIconTable, tag: TableTag, locale: Locale): { icon: string; name: string } | null

// components
export default function RoleGlyph(props: { role: Role }): JSX.Element      // in a -1..1 box
export default function TextIcon(props: { tag: string; text: string })     // the icon, or `text`
```

- [ ] **Step 1: Write the failing lookup tests** in `src/lib/textIcons.test.ts`.

```ts
// ABOUTME: Tests what an icon tag finds in the committed table, in both languages.
// ABOUTME: scripts/text-icons.test.mjs checks that the table itself is complete.

import { beforeAll, describe, expect, it } from 'vitest'
import { findTextIcon, loadTextIcons, type TextIconTable } from './textIcons'

let table: TextIconTable
beforeAll(async () => {
  table = (await loadTextIcons())!
})

describe('findTextIcon', () => {
  it('finds a spell of the picker, named in the reader’s language', () => {
    const { icon, text } = table.spells['2825']!
    expect(findTextIcon(table, { kind: 'spell', id: 2825 }, 'en')).toEqual({ icon, name: 'Bloodlust' })
    expect(findTextIcon(table, { kind: 'spell', id: 2825 }, 'fr')).toEqual({ icon, name: text.fr!.name })
    expect(text.fr!.name).not.toBe('Bloodlust')
  })

  it('finds a class by its name in either language, whichever the reader chose', () => {
    const mage = { icon: 'classicon_warlock', name: 'Warlock' }
    expect(findTextIcon(table, { kind: 'name', name: 'warlock' }, 'en')).toEqual(mage)
    expect(findTextIcon(table, { kind: 'name', name: 'démoniste' }, 'en')).toEqual(mage)
    expect(findTextIcon(table, { kind: 'name', name: 'warlock' }, 'fr')).toEqual({ ...mage, name: 'Démoniste' })
  })

  it('names a specialization with its class, as MDT’s picker does', () => {
    expect(findTextIcon(table, { kind: 'spec', id: 253 }, 'en')?.name).toBe('Beast Mastery Hunter')
    expect(findTextIcon(table, { kind: 'spec', id: 253 }, 'fr')?.name).toBe('Maîtrise des bêtes Chasseur')
  })

  it('finds nothing for what the table does not hold', () => {
    expect(findTextIcon(table, { kind: 'spell', id: 1 }, 'en')).toBeNull()
    expect(findTextIcon(table, { kind: 'spec', id: 1 }, 'en')).toBeNull()
    expect(findTextIcon(table, { kind: 'name', name: 'left' }, 'en')).toBeNull()
  })
})
```

  (Rename the local `mage` to `warlock` when writing it.)

- [ ] **Step 2: Watch them fail, then write `src/lib/textIcons.ts`.**

```ts
// ABOUTME: The icons and names MDT's text tags stand for: the picker's spells, the classes and their specs.
// ABOUTME: A generated table in a chunk of its own, fetched only once a text object holds such a tag.

import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import type { IconTag } from './mdt/iconTags'

/** An icon of `public/icons/`, and the name of what it shows. English is always there. */
interface NamedIcon {
  icon: string
  text: Record<typeof DEFAULT_LOCALE, { name: string }> & Partial<Record<Locale, { name: string }>>
}

/** `src/data/generated/text-icons.json`, written by `scripts/fetch-text-icons.mjs`. */
export interface TextIconTable {
  spells: Partial<Record<string, NamedIcon>>
  classes: Record<string, NamedIcon>
  specs: Partial<Record<string, NamedIcon & { class: string }>>
}

/** The tags the table answers. Markers and roles are drawn by the app itself. */
export type TableTag = Exclude<IconTag, { kind: 'marker' | 'role' }>

let table: Promise<TextIconTable | null> | undefined

/**
 * The table, fetched once and for all, as React's `use()` wants it. It resolves to null when the chunk
 * would not load: a text stays readable with its tags as written, so the page offers no reload for it.
 */
export function loadTextIcons(): Promise<TextIconTable | null> {
  table ??= import('../data/generated/text-icons.json').then(
    (module) => module.default as TextIconTable,
    () => null,
  )
  return table
}

const nameOf = (entry: NamedIcon, locale: Locale): string => (entry.text[locale] ?? entry.text[DEFAULT_LOCALE]).name

/** The icon a tag stands for and its name in the reader's language, or null when the table lacks it. */
export function findTextIcon(
  { spells, classes, specs }: TextIconTable,
  tag: TableTag,
  locale: Locale,
): { icon: string; name: string } | null {
  if (tag.kind === 'spec') {
    const spec = specs[tag.id]
    return spec ? { icon: spec.icon, name: `${nameOf(spec, locale)} ${nameOf(classes[spec.class], locale)}` } : null
  }
  const entry =
    tag.kind === 'spell'
      ? spells[tag.id]
      : // A class goes by its name in any language the table holds, as a marker does.
        Object.values(classes).find((c) => Object.values(c.text).some(({ name }) => name.toLowerCase() === tag.name))
  return entry ? { icon: entry.icon, name: nameOf(entry, locale) } : null
}
```

- [ ] **Step 3: Write the failing layer tests** in `TextLayer.test.tsx`. The existing colour test expects
  `then {skull}` in the box's words: change its text to `then {left}` and await nothing, or drop the tag
  from it. Then a new block, whose dungeon loads in a `beforeAll`:

```tsx
describe('TextLayer — the icon tags', () => {
  const SLUG = 'murder-row'
  beforeAll(async () => {
    await Promise.all([loadDungeon(SLUG, 'fr'), loadTextIcons()])
  })
  const icons = () => screen.getAllByRole('img').map((el) => el.getAttribute('aria-label'))

  it('draws a marker and a role in place of their tags, each with its name', () => {
    renderEn(<TextLayer texts={[text('{skull} then {tank}{healer}{dps}')]} />)
    expect(box().textContent).toBe(' then ')
    expect(icons()).toEqual(['Skull', 'Tank', 'Healer', 'Damage'])
    for (const icon of screen.getAllByRole('img')) {
      expect(icon.tagName).toBe('svg')
      expect([icon.style.width, icon.style.height, icon.style.verticalAlign]).toEqual(['1em', '1em', 'top'])
    }
  })

  it('draws a spell of the open dungeon from its own label', () => {
    const id = getDungeon(SLUG)!.enemies.flatMap((e) => e.spells).find((s) => getSpell(s.id))!.id
    const spell = getSpell(id)!
    renderEn(<TextLayer texts={[text(`kick {spell:${id}}`)]} />)
    expect(icons()).toEqual([spell.name])
    expect(screen.getByRole('img').style.backgroundImage).toContain(iconUrl(spell.icon))
  })

  it('draws a spell, a class and a specialization from the table, zoomed as MDT crops them', async () => {
    await openEn(<TextLayer texts={[text('{spell:2825} {Warlock} {spec:253}')]} />)
    await screen.findByRole('img', { name: 'Bloodlust' })
    expect(icons()).toEqual(['Bloodlust', 'Warlock', 'Beast Mastery Hunter'])
    const warlock = screen.getByRole('img', { name: 'Warlock' })
    expect(warlock.style.backgroundImage).toContain(iconUrl('classicon_warlock'))
    expect(warlock.style.backgroundSize).toBe('120%')
  })

  it('names them in the reader’s language', async () => {
    await openFr(<TextLayer texts={[text('{skull} {dps} {warlock}')]} />)
    await screen.findByRole('img', { name: 'Démoniste' })
    expect(icons()).toEqual(['Crâne', 'Dégâts', 'Démoniste'])
  })

  it('leaves as written a tag it has no icon for, in the colour around it', async () => {
    await openEn(<TextLayer texts={[text('|cff1eff00{left}|r {icon:134400} {spell:1}')]} />)
    expect(await screen.findByText('{left}')).toBeTruthy()
    expect(box().textContent).toBe('{left} {icon:134400} {spell:1}')
    expect(screen.getByText('{left}').style.color).toBe('rgb(30, 255, 0)')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('draws a text that holds an icon alone', () => {
    renderEn(<TextLayer texts={[text('{skull}')]} />)
    expect(icons()).toEqual(['Skull'])
  })
})
```

  New imports: `getDungeon`, `getSpell`, `iconUrl` from `../../lib/data`, `loadDungeon` from
  `../../lib/codex`, `loadTextIcons` from `../../lib/textIcons`, `openEn`, `openFr` from the test renderer.

- [ ] **Step 4: Watch them fail, then write the glyphs.** `MarkerGlyph.tsx` exports its outline for its
  sibling and uses it:

```tsx
/** The dark outline every glyph drawn here shares, in units of its -1..1 box. */
export const GLYPH_OUTLINE = { stroke: OUTLINE, strokeWidth: 0.14, strokeLinejoin: 'round' } as const
```

  `RoleGlyph.tsx`:

```tsx
// ABOUTME: A role's icon, drawn as an SVG shape: a blue shield, a green cross, a red sword.
// ABOUTME: A sibling of MarkerGlyph, for the {tank}, {healer} and {dps} tags of MDT's text objects.

import type { Role } from '../../lib/mdt/iconTags'
import { GLYPH_OUTLINE } from './MarkerGlyph'

/**
 * Each role in a box from -1 to 1, y pointing down. Drawn here rather than taken from the game, whose
 * role icons are interface art the addon only names (`ROLE_ATLASES`, `Modules/PresetTextIcons.lua`).
 */
const SHAPES: Record<Role, { color: string; shape: string }> = {
  tank: {
    color: '#3f8cff',
    shape: 'M0,-0.95 L0.82,-0.66 V0 C0.82,0.48 0.46,0.8 0,0.97 C-0.46,0.8 -0.82,0.48 -0.82,0 V-0.66 Z',
  },
  healer: {
    color: '#2fd35a',
    shape: 'M-0.3,-0.9 H0.3 V-0.3 H0.9 V0.3 H0.3 V0.9 H-0.3 V0.3 H-0.9 V-0.3 H-0.3 Z',
  },
  // A blade pointing up and right, its guard across it, its grip below.
  dps: {
    color: '#f0503c',
    shape:
      'M0.92,-0.92 L0.82,-0.4 L-0.13,0.55 L0.05,0.73 L-0.15,0.93 L-0.42,0.66 L-0.72,0.96 L-0.96,0.72 L-0.66,0.42 L-0.93,0.15 L-0.73,-0.05 L-0.55,0.13 L0.4,-0.82 Z',
  },
}

export default function RoleGlyph({ role }: { role: Role }) {
  const { color, shape } = SHAPES[role]
  return <path d={shape} fill={color} {...GLYPH_OUTLINE} />
}
```

- [ ] **Step 5: Write `TextIcon.tsx`.**

```tsx
// ABOUTME: One icon tag of an MDT text object, drawn in its line of text, or left as it is written.
// ABOUTME: Markers and roles are glyphs, spells, classes and specs the game's own icons.

import { Suspense, use, type CSSProperties, type ReactNode } from 'react'
import { getSpell, iconUrl } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import { readIconTag } from '../../lib/mdt/iconTags'
import { RAID_MARKERS } from '../../lib/mdt/markers'
import { findTextIcon, loadTextIcons, type TableTag } from '../../lib/textIcons'
import MarkerGlyph from './MarkerGlyph'
import RoleGlyph from './RoleGlyph'

/**
 * A square of the font's size at the top of a line as high: the icon fills its line, as in MDT, and
 * follows the text's size, its alignment and its rotation.
 */
const SQUARE: CSSProperties = { display: 'inline-block', width: '1em', height: '1em', verticalAlign: 'top' }

/** A glyph drawn here, with room around its -1..1 box for the outline. */
const Glyph = ({ name, children }: { name: string; children: ReactNode }) => (
  <svg role="img" aria-label={name} viewBox="-1.1 -1.1 2.2 2.2" style={SQUARE}>
    {children}
  </svg>
)

/** An icon of the game, a fifth larger than its square: that cuts off the border of its art, as MDT
    does (`MythicDungeonTools_UI/Kit/Icon.lua`). */
const GameIcon = ({ name, icon }: { name: string; icon: string }) => (
  <span
    role="img"
    aria-label={name}
    style={{ ...SQUARE, backgroundImage: `url("${iconUrl(icon)}")`, backgroundPosition: 'center', backgroundSize: '120%' }}
  />
)

/** A tag only the table can answer. Suspends until the table is there. */
function TableIcon({ tag, text }: { tag: TableTag; text: string }) {
  const { locale } = useI18n()
  const table = use(loadTextIcons())
  const found = table && findTextIcon(table, tag, locale)
  return found ? <GameIcon {...found} /> : text
}

/**
 * `tag` is what stands between the braces and `text` the whole tag, shown when there is no icon for
 * it. While the table loads, an empty square holds the icon's place, so the text does not move.
 */
export default function TextIcon({ tag, text }: { tag: string; text: string }) {
  const { locale, t } = useI18n()
  const icon = readIconTag(tag)
  if (!icon) return text
  if (icon.kind === 'marker') {
    return (
      <Glyph name={t(`marker.${RAID_MARKERS[icon.marker - 1].name}`)}>
        <MarkerGlyph marker={icon.marker} size={2} />
      </Glyph>
    )
  }
  if (icon.kind === 'role') {
    return (
      <Glyph name={t(`textIcon.${icon.role}`)}>
        <RoleGlyph role={icon.role} />
      </Glyph>
    )
  }
  // A spell of the open dungeon came with it, and needs no table.
  const spell = icon.kind === 'spell' ? getSpell(icon.id, locale) : undefined
  if (spell) return <GameIcon {...spell} />
  return (
    <Suspense fallback={<span style={SQUARE} />}>
      <TableIcon tag={icon} text={text} />
    </Suspense>
  )
}
```

  In `TextLayer.tsx`, the run's span holds
  `{run.tag ? <TextIcon tag={run.tag} text={run.text} /> : run.text}`. In `en.ts` and `fr.ts`, next to the
  marker names: `'textIcon.tank'`, `'textIcon.healer'`, `'textIcon.dps'` — *Tank*, *Healer*, *Damage*;
  *Tank*, *Soigneur*, *Dégâts*.

- [ ] **Step 6:** `npx vitest run --project app src/components/map src/lib --reporter=verbose`,
  `npm run typecheck`, then `npm run build`: the table must be a chunk of its own, `text-icons-<hash>.js`,
  and no other chunk may hold `classicon_warlock`.
- [ ] **Step 7: Commit:** "Draw the icon tags of MDT's text objects".

### Task 5: Prove it on a real export and in a real browser

- [ ] **Step 1: The fixture.** Copy `C:/Users/damien/claude_perso/mdt-export-113-114.txt` to
  `src/lib/mdt/__fixtures__/real-export-icons.txt`, then anonymise the copy with
  `node scripts/patch-fixture-name.mjs "icon route" <copy>`, its output discarded: it prints the old
  names. Check that the decoded copy holds no `createdBy` but `Anon`. Never print or quote the original.
  Describe what it holds in `__fixtures__/README.md`.
- [ ] **Step 2: The codec,** in `codec.test.ts`, in the shape of the *with text objects* block: the CBOR
  of the re-encoded route is the game's, byte for byte; the tags stand in the texts as written.
- [ ] **Step 3: The scenarios,** in `e2e/text-icons.spec.ts`, each watched failing first (with
  `TextLayer` drawing `run.text` alone):
  1. Every tag of the export's texts is an icon, as wide and as tall as its text's font at the map's
     zoom, before and after three clicks on *Zoom in*; every image asked for comes from the site, and
     answers 200.
  2. `real-export-text.txt`, which holds no tag, never fetches `/assets/text-icons-`.
  3. With `**/assets/text-icons-*.js` answering 404, a spell's tag shows as text, a marker beside it
     still as an icon, and no alert.
  4. In a copy of the export whose text is turned by 30°, an icon's bounding box is
     `cos 30° + sin 30°` times its side, so the icon turns with its text.
  5. The string copied after the import holds the same tags.
- [ ] **Step 4:** `npm run build`, then `npm run test:e2e -- text-icons text-objects`.
- [ ] **Step 5: Commit:** "Prove the icon tags on a real export, in a real browser".

### Task 6: Say so in the documents

- [ ] `README.md`: *Drawing on the map* says what a text's tags show and which stay as text; the script
  table gains `npm run fetch:text-icons`, and *Chains the four scripts* becomes *five*.
- [ ] `NOTICE.md`: `public/icons/*.jpg` holds spell, class and specialization icons;
  `src/data/generated/text-icons.json` their names; MDT's two Lua files among the verbatim fixtures; the
  *Wowhead* section names the second script.
- [ ] `AGENTS.md`: the generated data row mentions the icons of MDT's text tags.
- [ ] `.claude/skills/mdt-pipeline/SKILL.md`: the fifth script and why it reads `MDT_PATH` itself; the new
  fixture. `i18n`: class and specialization names come from the table. `testing`: the new suites, the
  fixtures, the end-to-end scenarios. `mdt-update`: what the script does on an MDT update, and its
  `FORCE=1` after a patch.
- [ ] Commit: "Document the icon tags of MDT's text objects".

### Before the pull request

- [ ] A whole-branch review, then `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e`.
- [ ] A screenshot for Damien, the role glyphs included.
- [ ] The pull request: `Closes #113`, and the in-game comparison step by step.
