# Load a dungeon's data when its page opens — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the main chunk carries code, the season list, the dungeon index and the home cards; a dungeon's data, cards and labels load when a page needs that dungeon, and Vite's 500 kB chunk warning is gone.

**Architecture:** a Vite plugin (`codexData`, `src/build/`) serves one base module per dungeon and one per translated language as virtual modules, plus a table of `import()` calls that reach them. `data.ts` and `content.ts` keep their synchronous getters but read stores that `loadDungeon` (`src/lib/codex.ts`) fills; pages call `use(loadDungeon(...))` under a `<Suspense>`. The home cards and the search index are computed at build time by the plugin running the app's own functions over every dungeon.

**Tech Stack:** React 19 (`use`, `lazy`, `Suspense`, `startTransition`), react-router 7 (`HashRouter`), Vite 6.4, Vitest 4, Playwright, TypeScript.

**Spec:** [docs/plans/2026-12-13-lazy-dungeon-data-design.md](2026-12-13-lazy-dungeon-data-design.md). Read it before any task: it holds the decisions and why.

## Global Constraints

- Read `CLAUDE.md` and `.claude/skills/testing/SKILL.md` before the first task. TDD for every task: the failing test first, watched failing.
- No mocks. Tests read the real generated data and the real `content/`. A test may build data in the app's own formats (a `CardFile`, a `HomeCard`, a `CodexLoaders` table), as `withSeasonAs()` does for seasons.
- Test output must be pristine. An expected `console.error` / `console.warn` is spied with `vi.spyOn(...).mockImplementation(() => {})`, asserted, and restored.
- Component tests start with `// @vitest-environment jsdom`, declare `afterEach(cleanup)`, and mount through `renderEn` / `renderFr` from `src/test/render.tsx`.
- Every new code file starts with two `// ABOUTME: ` lines. Comments are evergreen: no "new", "now", "temporary", "after the refactor".
- Code, comments, commits and developer-facing errors are in English. UI strings go through `src/lib/i18n/en.ts` and `fr.ts`; `npm run typecheck` proves the two dictionaries match.
- Vitest stays on 4.x and `@cloudflare/vitest-pool-workers` on 0.13.0 or later. Add no dependency.
- Modules the `codexData` plugin imports, directly or not, must not use `import.meta.glob`, nor read `import.meta.env` at module scope: they run in Node when Vite loads its config.
- Shell on this machine: prefix `export PATH="/c/Program Files/nodejs:$PATH";` before `npm`/`node`/`npx`. `rm` is denied: delete tracked files with `git rm`, others with `node -e "require('fs').unlinkSync('<path>')"`.
- Commit with `git -c user.name="Damien Goldenberg" commit -F <message file>`, the message file written in the scratchpad. Imperative subject saying what the commit does, no `feat:` prefix, a body saying why, and the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stage files by name. Never `--no-verify`.
- `CONTRIBUTING.md` and `CONTRIBUTING.fr.md` change in the same commit or not at all; so do `docs/writing-cards.md` and `docs/writing-cards.fr.md`.
- Run one test file with `npm test -- <path>`; the whole suite with `npm test`; types with `npm run typecheck`.

## File map

| File | Responsibility |
| --- | --- |
| `src/lib/cardFile.ts` (new) | Card file naming and frontmatter: `splitFrontmatter`, `splitLocale`, `parseCardFile`, `CardFile` |
| `src/lib/bundle.ts` (new) | The data shapes the plugin hands the app: `BaseBundle`, `LocaleBundle`, `CodexLoaders` |
| `src/lib/data.ts` | Stores filled by `registerDungeon` / `registerSpells` / `registerNpcs`; getters unchanged |
| `src/lib/content.ts` | Store filled by `registerCards`; merge, render and getters unchanged |
| `src/lib/register.ts` (new) | `registerBundle`, `registerTranslationBundle`: the one path from a bundle to the stores |
| `src/lib/eager.ts` (new, deleted in Task 8) | Registers everything at start-up from eager globs, so the app works while pages are moved to loading |
| `src/build/bundles.ts` (new) | Node: reads one dungeon's files into a `BaseBundle` / `LocaleBundle`; lists the loadable slugs |
| `src/build/codexData.ts` (new) | The Vite plugin: virtual modules, chunk names, dev reload, build-time home cards and search index |
| `src/lib/codex.ts` (new) | Browser side: `loadDungeon`, `loadDungeons`, `loadSearchIndex`, `getHomeCard`, `CodexLoadError`, `asLoadError` |
| `src/lib/homeCards.ts` (new) | `homeCard(slug, locale)` and `homeCards()`: what a home card shows |
| `src/lib/search.ts` | Serialisable `SearchEntry`, exported `buildIndex`, `registerSearchIndex` |
| `src/components/LoadBoundary.tsx` (new) | Catches a `CodexLoadError`, offers Reload; lets every other error through |
| `src/components/PageLoading.tsx` (new) | The one-line loading fallback |
| `src/virtual-codex.d.ts` (new) | Declares `virtual:codex/*` to TypeScript |
| `scripts/spell-ids.d.mts` (new) | Types for `collectSpellIds`, so the plugin shares the extraction's spell rule |
| `src/test/load.ts` (new, Task 8) | `loadEverything()` for tests that sweep every dungeon |

---

### Task 1: Card file parsing in its own module

Moves the frontmatter and file-name rules out of `content.ts`, so the plugin (Node) and the start-up load can share them, and adds `parseCardFile`.

**Files:**
- Create: `src/lib/cardFile.ts`, `src/lib/cardFile.test.ts`
- Modify: `src/lib/content.ts` (lines 23, 118-130, 147-238), `src/lib/content.integrity.test.ts:8`

**Interfaces:**
- Produces: `interface CardFile { path: string; name: string; data: Record<string, unknown>; body: string }`; `splitFrontmatter(raw: string): { data: Record<string, unknown>; body: string }`; `parseCardFile(path: string, raw: string): { slug: string; locale: Locale; card: CardFile } | undefined`. `splitLocale` moves too, and stays private as it is today.

- [ ] **Step 1: Write the failing test** — `src/lib/cardFile.test.ts`:

```ts
// ABOUTME: Tests reading one card file: its dungeon folder, its language suffix and its frontmatter.
// ABOUTME: Runs on the reference pair under content/altar-of-fangs/, read off disk.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCardFile } from './cardFile'

const read = (path: string) => parseCardFile(path, readFileSync(path, 'utf8'))

describe('parseCardFile', () => {
  it('reads a base card: its dungeon, the default language and its frontmatter', () => {
    const parsed = read('content/altar-of-fangs/270306-ritual-chieftain.md')!
    expect(parsed.slug).toBe('altar-of-fangs')
    expect(parsed.locale).toBe('en')
    expect(parsed.card.name).toBe('270306-ritual-chieftain')
    expect(parsed.card.path).toBe('content/altar-of-fangs/270306-ritual-chieftain.md')
    expect(parsed.card.data.npcId).toBe(270306)
  })

  it('reads the language off a translation, and leaves it out of the name', () => {
    const parsed = read('content/altar-of-fangs/270306-ritual-chieftain.fr.md')!
    expect(parsed.locale).toBe('fr')
    expect(parsed.card.name).toBe('270306-ritual-chieftain')
  })

  it('accepts a glob’s relative path and Windows separators', () => {
    expect(parseCardFile('../../content/kings-rest/_dungeon.md', '')?.slug).toBe('kings-rest')
    expect(parseCardFile('C:\\repo\\content\\kings-rest\\_dungeon.fr.md', '')?.locale).toBe('fr')
  })

  it('refuses a path outside content/<slug>/', () => {
    expect(parseCardFile('README.md', '')).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- src/lib/cardFile.test.ts`
Expected: FAIL, `Failed to resolve import "./cardFile"`.

- [ ] **Step 3: Create `src/lib/cardFile.ts`**

Move `FRONTMATTER` (content.ts:118), `splitFrontmatter` (120-130, exported, with its comment) and `splitLocale` (154-168, private, with its comment) out of `content.ts` verbatim, and add `CardFile` and `parseCardFile`. The path regex is the one the loop uses today (content.ts:203):

```ts
// ABOUTME: Reads one card file under content/: its dungeon folder, its language suffix and its frontmatter.
// ABOUTME: Shared by everything that reads cards — off disk at build time, out of a glob at start-up.

import { parse as parseYaml } from 'yaml'
import { DEFAULT_LOCALE, isLocale, type Locale } from './i18n/locales'

/** One card file, its frontmatter parsed: what the content store takes, whatever read the file. */
export interface CardFile {
  /** Where the file sits, for warnings. Ends in `content/<slug>/<file>.md`. */
  path: string
  /** The file name without `.md` and without its language suffix: `134251-seneschal-mbara`, `_dungeon`. */
  name: string
  data: Record<string, unknown>
  body: string
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/

/** Exported for the integrity test, which reads the same frontmatter straight off disk. */
export function splitFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  // …the body moved verbatim from content.ts…
}

/**
 * …the comment moved verbatim from content.ts…
 */
function splitLocale(name: string): { name: string; locale: Locale } {
  // …the body moved verbatim from content.ts…
}

const CARD_PATH = /content\/([^/]+)\/(.+)\.md$/

/**
 * One card file's text, read into what the content store takes. `undefined` for a path outside
 * `content/<slug>/`, which no card can be.
 */
export function parseCardFile(
  path: string,
  raw: string,
): { slug: string; locale: Locale; card: CardFile } | undefined {
  const m = CARD_PATH.exec(path.replace(/\\/g, '/'))
  if (!m) return undefined
  const [, slug, rawName] = m
  const { name, locale } = splitLocale(rawName)
  return { slug, locale, card: { path, name, ...splitFrontmatter(raw) } }
}
```

Write out the moved bodies in full — the `…` above only marks where they go.

- [ ] **Step 4: Rewire `content.ts` and the integrity test**

In `content.ts`: delete the `yaml` import (line 23), `FRONTMATTER`, `splitFrontmatter` and `splitLocale`; import `parseCardFile` from `./cardFile`; replace the head of the loop over `files` (lines 202-207: the regex, `splitLocale`, `splitFrontmatter`) with:

```ts
for (const [filePath, raw] of Object.entries(files)) {
  const parsed = parseCardFile(filePath, raw)
  if (!parsed) continue
  const { slug, locale, card } = parsed
  const { name, data, body } = card
```

and leave the rest of the loop body as it is. In `content.integrity.test.ts:8`, import `isRank` from `./content` and `splitFrontmatter` from `./cardFile`. Check with `git grep -n "splitFrontmatter\|splitLocale"` that nothing else imports them from `./content`.

- [ ] **Step 5: Run the tests**

Run: `npm test -- src/lib/cardFile.test.ts src/lib/content.test.ts src/lib/content.integrity.test.ts` then `npm run typecheck`.
Expected: PASS, no type error.

- [ ] **Step 6: Commit** — subject `Read card files in a module of their own`; body: the plugin, which runs in Node, and the start-up load will both read cards, and the naming rules must live once. Stage `src/lib/cardFile.ts src/lib/cardFile.test.ts src/lib/content.ts src/lib/content.integrity.test.ts`.

---

### Task 2: Stores filled by registration

`data.ts` and `content.ts` stop loading anything themselves. They expose registration functions, and a start-up module (`eager.ts`) registers everything from the eager globs, so the app behaves exactly as before.

**Files:**
- Create: `src/lib/bundle.ts`, `src/lib/eager.ts`, `src/test/setup.ts`, `src/lib/registration.test.ts`
- Modify: `src/lib/data.ts`, `src/lib/content.ts`, `src/main.tsx`, `vite.config.ts`

**Interfaces:**
- Consumes: `CardFile`, `parseCardFile` (Task 1).
- Produces: in `data.ts`, `registerDungeon(dungeon: Dungeon): void`, `registerSpells(entries: Record<string, SpellEntry>): void`, `registerNpcs(entries: Record<string, NpcEntry>): void`; in `content.ts`, `registerCards(slug: string, locale: Locale, cards: CardFile[]): void`; in `bundle.ts`, `BaseBundle`, `LocaleBundle`.

- [ ] **Step 1: Write the failing test** — `src/lib/registration.test.ts`:

```ts
// ABOUTME: Tests the stores' registration: labels merging a language at a time, cards replaced per dungeon and language.
// ABOUTME: Registers under ids and a slug no real dungeon uses, so the real data in the stores is untouched.

import { describe, expect, it, vi } from 'vitest'
import type { CardFile } from './cardFile'
import { getMobContent, registerCards } from './content'
import { getSpell, registerSpells } from './data'

const SLUG = '__registration__'
const card = (name: string, data: Record<string, unknown>, body = ''): CardFile => ({
  path: `content/${SLUG}/${name}.md`,
  name,
  data,
  body,
})

describe('registerSpells', () => {
  it('keeps the languages a spell already has when another arrives', () => {
    registerSpells({ '999999901': { id: 999999901, icon: 'x', text: { en: { name: 'Alpha' } } } })
    registerSpells({ '999999901': { id: 999999901, icon: 'x', text: { fr: { name: 'Alpha FR' } } } })
    expect(getSpell(999999901, 'en')!.name).toBe('Alpha')
    expect(getSpell(999999901, 'fr')!.name).toBe('Alpha FR')
  })
})

describe('registerCards', () => {
  it('serves a card once registered, and drops it when its dungeon is registered again without it', () => {
    registerCards(SLUG, 'en', [card('1-first', { npcId: 1, threat: 'high' })])
    expect(getMobContent(SLUG, 1)?.threat).toBe('high')
    registerCards(SLUG, 'en', [])
    expect(getMobContent(SLUG, 1)).toBeUndefined()
  })

  it('layers a translation registered after its base', () => {
    registerCards(SLUG, 'en', [card('2-second', { npcId: 2, trap: 'Base trap.' })])
    registerCards(SLUG, 'fr', [card('2-second', { npcId: 2, trap: 'Piège.' })])
    expect(getMobContent(SLUG, 2, 'fr')?.trap).toBe('Piège.')
    expect(getMobContent(SLUG, 2, 'en')?.trap).toBe('Base trap.')
  })

  it('warns about a card with no npcId and skips it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerCards(SLUG, 'en', [card('stray', {})])
    expect(warn).toHaveBeenCalledWith(`content/${SLUG}/stray.md: missing npcId field, file ignored`)
    warn.mockRestore()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- src/lib/registration.test.ts`
Expected: FAIL, `registerSpells` / `registerCards` are not exported.

- [ ] **Step 3: Create `src/lib/bundle.ts`**

```ts
// ABOUTME: The shapes the codexData plugin hands the app: a dungeon's base bundle and one bundle per translated language.
// ABOUTME: Plain data, built in Node at build time and registered with the stores when a page needs the dungeon.

import type { CardFile } from './cardFile'
import type { Locale } from './i18n/locales'
import type { Dungeon, NpcEntry, SpellEntry } from './types'

/**
 * What every reader of a dungeon loads. `dungeon` is absent for a folder under `content/` that has
 * no MDT file — `__fixtures__`. Labels hold the default language's text only.
 */
export interface BaseBundle {
  slug: string
  dungeon?: Dungeon
  cards: CardFile[]
  spells: Record<string, SpellEntry>
  npcs: Record<string, NpcEntry>
}

/**
 * What a reader of one translated language loads on top of the base: that language's cards, and
 * its text for the base's spells and creatures. Never read alone — a translation is layered over
 * its base field by field, and its labels merge into the base's entries.
 */
export interface LocaleBundle {
  slug: string
  locale: Locale
  cards: CardFile[]
  spells: Record<string, SpellEntry>
  npcs: Record<string, NpcEntry>
}
```

- [ ] **Step 4: Turn `data.ts` into stores**

- Remove the `import.meta.glob` block (lines 30-40) and the `npcs.json` and `spells.json` imports. Keep `dungeons.json` and `mdt.json`.
- Replace the two ABOUTME lines and the header comment (lines 1-9) with:

```ts
// ABOUTME: Access to the MDT data extracted into src/data/generated/, held in stores that loading fills.
// ABOUTME: Resolves dungeons, lookups, spells per language, and the asset and Wowhead URLs.

/**
 * Access to the data extracted from MDT.
 *
 * The stores below start empty: a dungeon's file and its labels are registered when it is loaded
 * (`register.ts`), and the getters read whatever has been registered. `dungeonList` and
 * `mdtRelease` are the exception — small, and needed by every page, they are imported outright.
 */
```

- Declare the stores, the lookup cache (moved up from its current place) and the registration functions before `getDungeon`:

```ts
const dungeons = new Map<string, Dungeon>()
const spells = new Map<string, SpellEntry>()
const npcs = new Map<string, NpcEntry>()
const lookupCache = new Map<string, DungeonLookup>()

/** A dungeon's MDT data. Replaces whatever was registered under its slug, lookup included. */
export function registerDungeon(dungeon: Dungeon): void {
  dungeons.set(dungeon.slug, dungeon)
  lookupCache.delete(dungeon.slug)
}

/**
 * Labels arrive a language at a time — the default with a dungeon's base, a translation with its
 * own bundle — so an entry already held keeps the languages it has and gains the new one.
 */
function mergeText<T extends { text: object }>(store: Map<string, T>, entries: Record<string, T>): void {
  for (const [id, entry] of Object.entries(entries)) {
    const held = store.get(id)
    store.set(id, held ? { ...held, ...entry, text: { ...held.text, ...entry.text } } : entry)
  }
}

export const registerSpells = (entries: Record<string, SpellEntry>): void => mergeText(spells, entries)
export const registerNpcs = (entries: Record<string, NpcEntry>): void => mergeText(npcs, entries)
```

- `getSpell` reads `spells.get(String(id))`; `getNpcLabel` reads `npcs.get(String(enemy.id))?.text`; `getLookup` keeps reading `dungeons.get(slug)`. Delete the old `spells` / `npcs` constants and the old `lookupCache` line.

- [ ] **Step 5: Turn `content.ts` into a store**

- Delete the `files` glob and the whole loop over it. Import `type CardFile` from `./cardFile` (drop the `parseCardFile` import Task 1 added).
- Move the `mobCache` and `dungeonCache` declarations (with their comment) up, next to `mobFiles` / `dungeonFiles`, and add after `slot`:

```ts
/**
 * Registers one dungeon's cards in one language, replacing any registered before for that pair:
 * a dungeon's cards arrive as a set, so a card deleted since the last registration goes with it.
 */
export function registerCards(slug: string, locale: Locale, cards: CardFile[]): void {
  for (const [key, byLocale] of mobFiles) if (key.startsWith(`${slug}/`)) delete byLocale[locale]
  const plan = dungeonFiles.get(slug)
  if (plan) delete plan[locale]
  // A merged entry depends on every language registered for it, so none can be kept.
  mobCache.clear()
  dungeonCache.clear()

  for (const { path, name, data, body } of cards) {
    // Generated templates only contain HTML help comments: they do not count as writing.
    const prose = body.replace(/<!--[\s\S]*?-->/g, '').trim()

    if (name === '_dungeon') {
      slot(dungeonFiles, slug)[locale] = {
        timer: data.timer as string | undefined,
        summary: data.summary as string | undefined,
        bosses: npcIdList(data.bosses),
        prose,
      }
      continue
    }

    const npcId = Number(data.npcId)
    if (!npcId) {
      console.warn(`${path}: missing npcId field, file ignored`)
      continue
    }

    slot(mobFiles, `${slug}/${npcId}`)[locale] = {
      npcId,
      threat: data.threat as Threat | undefined,
      role: data.role as string | undefined,
      rank: isRank(data.rank) ? data.rank : undefined,
      trap: data.trap as string | undefined,
      spells: (data.spells as SpellNote[] | undefined)?.filter((s) => s && Number(s.id)),
      tips: parseTips(data.tips, path),
      prose,
    }
  }
}
```

- `npcIdList` is declared below the old loop as a function declaration, so it is hoisted; leave it where it is.
- Keep the header comment, including its sentence on hot reloading; Task 8 rewrites it.

- [ ] **Step 6: Create the start-up load**

`src/lib/eager.ts`:

```ts
// ABOUTME: Registers every dungeon, label and card at start-up, read through eager globs.
// ABOUTME: Imported by main.tsx and the test setup; the codexData plugin, which runs in Node, must never reach it.

import { parseCardFile, type CardFile } from './cardFile'
import { registerCards } from './content'
import { registerDungeon, registerNpcs, registerSpells } from './data'
import type { Locale } from './i18n/locales'
import type { Dungeon, NpcEntry, SpellEntry } from './types'
import npcData from '../data/generated/npcs.json'
import spellData from '../data/generated/spells.json'

const modules = import.meta.glob<Dungeon>('../data/generated/*.json', { eager: true, import: 'default' })

/** `../../content/<slug>/<file>.md`, with an optional `.<locale>` before the extension. */
const files = import.meta.glob<string>('../../content/**/*.md', { eager: true, query: '?raw', import: 'default' })

// Dungeon files are the ones carrying an `enemies` list (excludes dungeons/spells).
for (const module of Object.values(modules)) {
  if (Array.isArray((module as Dungeon)?.enemies)) registerDungeon(module)
}
registerSpells(spellData as unknown as Record<string, SpellEntry>)
registerNpcs(npcData as unknown as Record<string, NpcEntry>)

const groups = new Map<string, { slug: string; locale: Locale; cards: CardFile[] }>()
for (const [path, raw] of Object.entries(files)) {
  const parsed = parseCardFile(path, raw)
  if (!parsed) continue
  const key = `${parsed.slug}/${parsed.locale}`
  const group = groups.get(key) ?? { slug: parsed.slug, locale: parsed.locale, cards: [] }
  group.cards.push(parsed.card)
  groups.set(key, group)
}
for (const { slug, locale, cards } of groups.values()) registerCards(slug, locale, cards)
```

`src/test/setup.ts`:

```ts
// ABOUTME: Runs before every file of the app test project: registers the codex the way main.tsx does at start-up.
// ABOUTME: Tests then read the real data through the same stores the pages read.

import '../lib/eager'
```

In `vite.config.ts`, add `setupFiles: ['src/test/setup.ts'],` to the `app` project's `test` block, after `exclude`. In `src/main.tsx`, add `import './lib/eager'` on the line before `import App from './App'`, with the comment `// Registers the codex's data before the first render.`

- [ ] **Step 7: Run everything**

Run: `npm test -- src/lib/registration.test.ts`, then `npm test`, then `npm run typecheck`, then `npm run build`.
Expected: all PASS; the build succeeds (its chunk warning is still there — the data has not moved yet).

- [ ] **Step 8: Commit** — subject `Fill the data and content stores by registration`; body: a page will register the dungeon it loads, so the stores must stop loading themselves; `eager.ts` keeps today's behaviour until pages load their own. Stage the files above by name.

---

### Task 3: Read one dungeon's bundles off disk

The Node side of the plugin: a dungeon's base bundle and its translation bundle, read from the committed files. No plugin yet.

**Files:**
- Create: `src/build/bundles.ts`, `src/build/bundles.test.ts`, `scripts/spell-ids.d.mts`

**Interfaces:**
- Consumes: `BaseBundle`, `LocaleBundle` (Task 2); `parseCardFile`, `CardFile` (Task 1); `collectSpellIds` (`scripts/spell-ids.mjs`).
- Produces: `listSlugs(root: string): string[]`; `readBaseBundle(root: string, slug: string): BaseBundle`; `readLocaleBundle(root: string, slug: string, locale: Locale): LocaleBundle`.

- [ ] **Step 1: Write the failing test** — `src/build/bundles.test.ts`:

```ts
// ABOUTME: Tests reading a dungeon's bundles off the committed files: its spells, creatures and cards, per language.
// ABOUTME: Real data throughout — Altar of Fangs for a dungeon, content/__fixtures__ for a folder with no MDT file.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { collectSpellIds } from '../../scripts/spell-ids.mjs'
import { dungeonList } from '../lib/data'
import type { Dungeon, NpcEntry, SpellEntry } from '../lib/types'
import { listSlugs, readBaseBundle, readLocaleBundle } from './bundles'

const ROOT = process.cwd()
const json = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T
const spells = json<Record<string, SpellEntry>>('src/data/generated/spells.json')
const npcs = json<Record<string, NpcEntry>>('src/data/generated/npcs.json')
const byNumber = (a: number, b: number) => a - b

describe('listSlugs', () => {
  it('lists every dungeon of dungeons.json and every folder under content/', () => {
    const slugs = listSlugs(ROOT)
    for (const { slug } of dungeonList) expect(slugs).toContain(slug)
    expect(slugs).toContain('__fixtures__')
  })
})

describe('readBaseBundle', () => {
  const bundle = readBaseBundle(ROOT, 'altar-of-fangs')
  const file = json<Dungeon>('src/data/generated/altar-of-fangs.json')

  it('carries the dungeon’s generated file', () => {
    expect(bundle.dungeon).toEqual(file)
  })

  it('carries exactly the spells its mobs and points of interest name, in English only', () => {
    const expected = collectSpellIds([file]).filter((id) => spells[id]).sort(byNumber)
    expect(Object.keys(bundle.spells).map(Number).sort(byNumber)).toEqual(expected)
    for (const entry of Object.values(bundle.spells)) {
      expect(Object.keys(entry.text).every((locale) => locale === 'en')).toBe(true)
    }
  })

  it('carries the creatures of its mobs', () => {
    const expected = [...new Set(file.enemies.map((e) => e.id))].filter((id) => npcs[id]).sort(byNumber)
    expect(Object.keys(bundle.npcs).map(Number).sort(byNumber)).toEqual(expected)
  })

  it('carries the base-language cards only', () => {
    expect(bundle.cards.some((c) => c.path.endsWith('.fr.md'))).toBe(false)
    expect(bundle.cards.find((c) => c.name === '270306-ritual-chieftain')?.data.npcId).toBe(270306)
  })
})

describe('readLocaleBundle', () => {
  const base = readBaseBundle(ROOT, 'altar-of-fangs')
  const fr = readLocaleBundle(ROOT, 'altar-of-fangs', 'fr')

  it('carries the translated cards only', () => {
    expect(fr.cards.length).toBeGreaterThan(0)
    expect(fr.cards.every((c) => c.path.endsWith('.fr.md'))).toBe(true)
  })

  it('carries French text only, for the base’s spells', () => {
    for (const [id, entry] of Object.entries(fr.spells)) {
      expect(base.spells[id]).toBeDefined()
      expect(Object.keys(entry.text)).toEqual(['fr'])
    }
    expect(fr.spells['1306911'].text.fr!.name).toBe('Démembrer')
  })
})

describe('a folder under content/ with no dungeon file', () => {
  it('yields its cards, and no dungeon and no labels', () => {
    const bundle = readBaseBundle(ROOT, '__fixtures__')
    expect(bundle.dungeon).toBeUndefined()
    expect(bundle.cards.length).toBeGreaterThan(0)
    expect(bundle.spells).toEqual({})
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- src/build/bundles.test.ts`
Expected: FAIL, `Failed to resolve import "./bundles"`.

- [ ] **Step 3: Declare `collectSpellIds`' types** — `scripts/spell-ids.d.mts`:

```ts
// ABOUTME: Types for spell-ids.mjs, so the codexData plugin's TypeScript shares the extraction's spell rule.
// ABOUTME: Only the shape collectSpellIds reads: a mob's spell list and a point of interest's spellId.

export function collectSpellIds(
  dungeons: Iterable<{
    enemies?: { spells?: { id: number }[] }[]
    pois?: { info?: { spellId?: number } }[]
  }>,
): number[]
```

- [ ] **Step 4: Write `src/build/bundles.ts`**

```ts
// ABOUTME: Reads one dungeon's files off disk into the bundles the codexData plugin serves: a base, and one per language.
// ABOUTME: Node only — the plugin and its tests call it; the browser receives its output as data.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectSpellIds } from '../../scripts/spell-ids.mjs'
import type { BaseBundle, LocaleBundle } from '../lib/bundle'
import { parseCardFile, type CardFile } from '../lib/cardFile'
import { DEFAULT_LOCALE, type Locale } from '../lib/i18n/locales'
import type { Dungeon, DungeonSummary, NpcEntry, SpellEntry } from '../lib/types'

const GENERATED = join('src', 'data', 'generated')
const CONTENT = 'content'

const readJson = <T>(root: string, ...parts: string[]): T =>
  JSON.parse(readFileSync(join(root, ...parts), 'utf8')) as T

/**
 * Every slug a page or a test can load, sorted: each dungeon `dungeons.json` lists, and each folder
 * under `content/` — which is how `__fixtures__` stays loadable without being a dungeon.
 */
export function listSlugs(root: string): string[] {
  const dungeons = readJson<DungeonSummary[]>(root, GENERATED, 'dungeons.json').map((d) => d.slug)
  const folders = readdirSync(join(root, CONTENT), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  return [...new Set([...dungeons, ...folders])].sort()
}

/** The dungeon's generated file, or nothing for a folder under `content/` that has none. */
function readDungeon(root: string, slug: string): Dungeon | undefined {
  return existsSync(join(root, GENERATED, `${slug}.json`))
    ? readJson<Dungeon>(root, GENERATED, `${slug}.json`)
    : undefined
}

/** The dungeon's cards in one language, by file name, so a bundle reads the same on every machine. */
function readCards(root: string, slug: string, locale: Locale): CardFile[] {
  const dir = join(root, CONTENT, slug)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((file) => file.endsWith('.md'))
    .sort()
    .flatMap((file) => {
      const parsed = parseCardFile(`${CONTENT}/${slug}/${file}`, readFileSync(join(dir, file), 'utf8'))
      return parsed?.locale === locale ? [parsed.card] : []
    })
}

/**
 * The labels of `ids`, each keeping one language's text. An id the label file lacks is left out —
 * the app names such a spell by its id. The base keeps an entry even with no text, for its icon; a
 * translation leaves out what Wowhead did not translate, since the base already falls back.
 */
function pickLabels<T extends { text: Partial<Record<Locale, unknown>> }>(
  all: Record<string, T>,
  ids: number[],
  locale: Locale,
): Record<string, T> {
  const picked: Record<string, T> = {}
  for (const id of ids) {
    const entry = all[String(id)]
    const text = entry?.text[locale]
    if (!entry || (text === undefined && locale !== DEFAULT_LOCALE)) continue
    picked[id] = { ...entry, text: text === undefined ? {} : { [locale]: text } }
  }
  return picked
}

const spellIdsOf = (dungeon?: Dungeon): number[] => (dungeon ? collectSpellIds([dungeon]) : [])
const npcIdsOf = (dungeon?: Dungeon): number[] => [...new Set((dungeon?.enemies ?? []).map((e) => e.id))]

function labels(root: string, dungeon: Dungeon | undefined, locale: Locale) {
  return {
    spells: pickLabels(readJson<Record<string, SpellEntry>>(root, GENERATED, 'spells.json'), spellIdsOf(dungeon), locale),
    npcs: pickLabels(readJson<Record<string, NpcEntry>>(root, GENERATED, 'npcs.json'), npcIdsOf(dungeon), locale),
  }
}

export function readBaseBundle(root: string, slug: string): BaseBundle {
  const dungeon = readDungeon(root, slug)
  return {
    slug,
    ...(dungeon && { dungeon }),
    cards: readCards(root, slug, DEFAULT_LOCALE),
    ...labels(root, dungeon, DEFAULT_LOCALE),
  }
}

export function readLocaleBundle(root: string, slug: string, locale: Locale): LocaleBundle {
  return {
    slug,
    locale,
    cards: readCards(root, slug, locale),
    ...labels(root, readDungeon(root, slug), locale),
  }
}
```

- [ ] **Step 5: Run the tests**

Run: `npm test -- src/build/bundles.test.ts` then `npm run typecheck`.
Expected: PASS.

- [ ] **Step 6: Commit** — subject `Read a dungeon's bundles off the committed files`; body: the plugin serves one dungeon at a time, so a dungeon's spells, creatures and cards must be read apart; the spell rule is the extraction's own `collectSpellIds`, so the two cannot disagree on what a dungeon needs.

---

### Task 4: The plugin's dungeon modules, and the browser's loader

**Files:**
- Create: `src/build/codexData.ts`, `src/build/codexData.test.ts`, `src/lib/register.ts`, `src/lib/codex.ts`, `src/lib/codex.test.ts`, `src/virtual-codex.d.ts`
- Modify: `src/lib/bundle.ts`, `vite.config.ts`

**Interfaces:**
- Consumes: Task 2's registration functions and bundle types; Task 3's `listSlugs`, `readBaseBundle`, `readLocaleBundle`.
- Produces:
  - `bundle.ts`: `type CodexModule<T> = () => Promise<{ default: T }>`; `interface CodexLoaders { dungeons: Record<string, { base: CodexModule<BaseBundle>; locales: Partial<Record<Locale, CodexModule<LocaleBundle>>> }> }`.
  - `register.ts`: `registerBundle(bundle: BaseBundle): void`, `registerTranslationBundle(bundle: LocaleBundle): void`.
  - `codex.ts`: `class CodexLoadError extends Error`; `asLoadError<T>(what: string, load: () => Promise<T>): Promise<T>`; `loadableSlugs(loaders?): string[]`; `loadDungeon(slug: string, locale: Locale, loaders?: CodexLoaders): Promise<void>`; `loadDungeons(slugs: string[], locale: Locale, loaders?: CodexLoaders): Promise<void>`.
  - `codexData.ts`: `codexData(root?: string): Plugin`; `chunkFileName(chunk: Rollup.PreRenderedChunk): string`; module ids `virtual:codex/loaders`, `virtual:codex/base/<slug>`, `virtual:codex/locale/<locale>/<slug>`; chunks named `assets/codex-base-<slug>-<hash>.js` and `assets/codex-locale-<locale>-<slug>-<hash>.js`.

- [ ] **Step 1: Write the failing tests**

`src/build/codexData.test.ts`:

```ts
// ABOUTME: Tests the codexData plugin's modules as Vite serves them: the loader table and a dungeon's two bundles.
// ABOUTME: Imports the real virtual modules, so the plugin, not a copy of it, is what answers.

import type { Rollup } from 'vite'
import { describe, expect, it } from 'vitest'
import type { CodexLoaders } from '../lib/bundle'
import { listSlugs, readBaseBundle, readLocaleBundle } from './bundles'
import { chunkFileName } from './codexData'

const ROOT = process.cwd()

describe('virtual:codex/loaders', () => {
  it('has a base and a French bundle for every slug a page or a test can load', async () => {
    const loaders = (await import('virtual:codex/loaders')).default as CodexLoaders
    expect(Object.keys(loaders.dungeons).sort()).toEqual(listSlugs(ROOT))
    for (const entry of Object.values(loaders.dungeons)) {
      expect(typeof entry.base).toBe('function')
      expect(typeof entry.locales.fr).toBe('function')
    }
  })
})

describe('a dungeon’s modules', () => {
  it('serve what the files hold', async () => {
    expect((await import('virtual:codex/base/kings-rest')).default).toEqual(readBaseBundle(ROOT, 'kings-rest'))
    expect((await import('virtual:codex/locale/fr/kings-rest')).default).toEqual(
      readLocaleBundle(ROOT, 'kings-rest', 'fr'),
    )
  })
})

describe('chunkFileName', () => {
  const named = (facadeModuleId: string | null) => chunkFileName({ facadeModuleId } as Rollup.PreRenderedChunk)

  it('names a codex chunk after what it holds', () => {
    expect(named('\0virtual:codex/base/kings-rest')).toBe('assets/codex-base-kings-rest-[hash].js')
    expect(named('\0virtual:codex/locale/fr/kings-rest')).toBe('assets/codex-locale-fr-kings-rest-[hash].js')
  })

  it('leaves every other chunk to Vite’s default name', () => {
    expect(named('/repo/src/routes/DungeonPage.tsx')).toBe('assets/[name]-[hash].js')
    expect(named(null)).toBe('assets/[name]-[hash].js')
  })
})
```

`src/lib/codex.test.ts`:

```ts
// ABOUTME: Tests loading a dungeon: what it registers, one promise per key, and a failed import as a CodexLoadError.
// ABOUTME: Serves the real content/__fixtures__ cards under a slug nothing else registers, so each load is observable.

import { describe, expect, it } from 'vitest'
import { listSlugs, readBaseBundle, readLocaleBundle } from '../build/bundles'
import type { CodexLoaders } from './bundle'
import { CodexLoadError, loadableSlugs, loadDungeon, loadDungeons } from './codex'
import { getMobContent } from './content'

const ROOT = process.cwd()
const SLUG = '__loaded__'
/** Ula'tek's Chosen: a written base with a half-translated French card, its trap translated. */
const NPC = 263109

/** The real fixture bundles, renamed, behind a table that records which ones were fetched. */
function fixtureTable(): CodexLoaders & { fetched: string[] } {
  const fetched: string[] = []
  const base = { ...readBaseBundle(ROOT, '__fixtures__'), slug: SLUG }
  const fr = { ...readLocaleBundle(ROOT, '__fixtures__', 'fr'), slug: SLUG }
  return {
    fetched,
    dungeons: {
      [SLUG]: {
        base: async () => (fetched.push('base'), { default: base }),
        locales: { fr: async () => (fetched.push('fr'), { default: fr }) },
      },
    },
  }
}

describe('loadDungeon', () => {
  it('registers the base, so the getters serve its cards', async () => {
    const table = fixtureTable()
    await loadDungeon(SLUG, 'en', table)
    expect(getMobContent(SLUG, NPC)?.isStub).toBe(false)
    expect(table.fetched).toEqual(['base'])
  })

  it('adds the translation for a French reader', async () => {
    const table = fixtureTable()
    await loadDungeon(SLUG, 'fr', table)
    expect([...table.fetched].sort()).toEqual(['base', 'fr'])
    expect(getMobContent(SLUG, NPC, 'fr')?.fallback.trap).toBe(false)
  })

  it('keeps one promise per dungeon and language, and fetches the base once for both', async () => {
    const table = fixtureTable()
    expect(loadDungeon(SLUG, 'en', table)).toBe(loadDungeon(SLUG, 'en', table))
    expect(loadDungeon(SLUG, 'fr', table)).not.toBe(loadDungeon(SLUG, 'en', table))
    await loadDungeon(SLUG, 'fr', table)
    expect(table.fetched.filter((name) => name === 'base')).toHaveLength(1)
  })

  it('turns a failed import into a CodexLoadError that keeps the cause', async () => {
    const failing: CodexLoaders = {
      dungeons: { gone: { base: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')), locales: {} } },
    }
    const error = await loadDungeon('gone', 'en', failing).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CodexLoadError)
    expect((error as CodexLoadError).cause).toBeInstanceOf(TypeError)
  })

  it('refuses a slug it has no loader for, as a bug rather than a failed load', async () => {
    const error = await loadDungeon('nowhere', 'en', fixtureTable()).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(CodexLoadError)
  })

  it('loads through the real table, which lists every slug the plugin does', async () => {
    expect(loadableSlugs()).toEqual(listSlugs(ROOT))
    await expect(loadDungeon('kings-rest', 'fr')).resolves.toBeUndefined()
  })
})

describe('loadDungeons', () => {
  it('loads several at once, under one promise per list', async () => {
    const slugs = ['kings-rest', 'ruby-life-pools']
    expect(loadDungeons(slugs, 'en')).toBe(loadDungeons(slugs, 'en'))
    await expect(loadDungeons(slugs, 'en')).resolves.toBeUndefined()
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -- src/build/codexData.test.ts src/lib/codex.test.ts`
Expected: FAIL — `virtual:codex/loaders` cannot be resolved, `./codex` does not exist.

- [ ] **Step 3: Add the loader table's type to `src/lib/bundle.ts`**

```ts
/** A virtual module's dynamic import, as the loader table holds it. */
export type CodexModule<T> = () => Promise<{ default: T }>

/** `virtual:codex/loaders`: for every slug, its base module and one module per translated language. */
export interface CodexLoaders {
  dungeons: Record<
    string,
    { base: CodexModule<BaseBundle>; locales: Partial<Record<Locale, CodexModule<LocaleBundle>>> }
  >
}
```

- [ ] **Step 4: Write `src/lib/register.ts`**

```ts
// ABOUTME: Registers a dungeon's bundles with the stores data.ts and content.ts read from.
// ABOUTME: The one path both the browser's loader and the build-time plugin take from a bundle to the stores.

import type { BaseBundle, LocaleBundle } from './bundle'
import { registerCards } from './content'
import { registerDungeon, registerNpcs, registerSpells } from './data'
import { DEFAULT_LOCALE } from './i18n/locales'

export function registerBundle(bundle: BaseBundle): void {
  if (bundle.dungeon) registerDungeon(bundle.dungeon)
  registerSpells(bundle.spells)
  registerNpcs(bundle.npcs)
  registerCards(bundle.slug, DEFAULT_LOCALE, bundle.cards)
}

/** Its labels merge into the base's entries, so the two can be registered in either order. */
export function registerTranslationBundle(bundle: LocaleBundle): void {
  registerSpells(bundle.spells)
  registerNpcs(bundle.npcs)
  registerCards(bundle.slug, bundle.locale, bundle.cards)
}
```

- [ ] **Step 5: Write `src/build/codexData.ts`**

```ts
// ABOUTME: The Vite plugin serving the codex's data as virtual modules, so a page loads only the dungeon it shows.
// ABOUTME: One base module per dungeon, one per translated language, and the table of imports that reaches them.

import { relative } from 'node:path'
import type { Plugin, Rollup } from 'vite'
import { DEFAULT_LOCALE, LOCALES, isLocale } from '../lib/i18n/locales'
import { listSlugs, readBaseBundle, readLocaleBundle } from './bundles'

const VIRTUAL = 'virtual:codex/'
const RESOLVED = `\0${VIRTUAL}`
const TRANSLATED = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE)

const asModule = (value: unknown): string => `export default ${JSON.stringify(value)}\n`
const importOf = (id: string): string => `() => import(${JSON.stringify(VIRTUAL + id)})`

/** `virtual:codex/loaders`: each entry an `import()`, which Rollup turns into a chunk of its own. */
function loadersModule(root: string): string {
  const rows = listSlugs(root).map((slug) => {
    const locales = TRANSLATED.map((locale) => `${JSON.stringify(locale)}: ${importOf(`locale/${locale}/${slug}`)}`)
    return `    ${JSON.stringify(slug)}: { base: ${importOf(`base/${slug}`)}, locales: { ${locales.join(', ')} } },`
  })
  return `export default {\n  dungeons: {\n${rows.join('\n')}\n  },\n}\n`
}

/** A codex chunk is named after what it holds, so the network panel and the end-to-end tests can tell them apart. */
export function chunkFileName(chunk: Rollup.PreRenderedChunk): string {
  const id = chunk.facadeModuleId
  return id?.startsWith(RESOLVED)
    ? `assets/codex-${id.slice(RESOLVED.length).replace(/\//g, '-')}-[hash].js`
    : 'assets/[name]-[hash].js'
}

export function codexData(root: string = process.cwd()): Plugin {
  return {
    name: 'codex-data',
    config: () => ({ build: { rollupOptions: { output: { chunkFileNames: chunkFileName } } } }),
    resolveId: (id) => (id.startsWith(VIRTUAL) ? `\0${id}` : undefined),
    load(id) {
      if (!id.startsWith(RESOLVED)) return undefined
      const [kind, ...rest] = id.slice(RESOLVED.length).split('/')
      if (kind === 'loaders') return loadersModule(root)
      if (kind === 'base' && rest.length === 1) return asModule(readBaseBundle(root, rest[0]))
      if (kind === 'locale' && rest.length === 2 && isLocale(rest[0])) {
        return asModule(readLocaleBundle(root, rest[1], rest[0]))
      }
      this.error(`No codex module is called "${id.slice(1)}".`)
    },
    // A card or a generated file changed. Any codex module may hold it, so all of them are dropped
    // and the page reloads, rather than tracing which ones read that file.
    handleHotUpdate({ file, server }) {
      const path = relative(root, file).replace(/\\/g, '/')
      if (!path.startsWith('content/') && !path.startsWith('src/data/generated/')) return
      for (const [id, module] of server.moduleGraph.idToModuleMap) {
        if (id.startsWith(RESOLVED)) server.moduleGraph.invalidateModule(module)
      }
      server.ws.send({ type: 'full-reload' })
      return []
    },
  }
}
```

In `vite.config.ts`: `import { codexData } from './src/build/codexData'` and `plugins: [react(), tailwindcss(), codexData()]`.

- [ ] **Step 6: Declare the virtual modules** — `src/virtual-codex.d.ts`:

```ts
// ABOUTME: Declares the codexData plugin's virtual modules to TypeScript, which cannot see them.
// ABOUTME: Typed unknown: they are generated data, cast where they are read, like the JSON in data.ts.

declare module 'virtual:codex/*' {
  const value: unknown
  export default value
}
```

- [ ] **Step 7: Write `src/lib/codex.ts`**

```ts
// ABOUTME: The browser's side of the codexData plugin: loads a dungeon's bundles and registers them with the stores.
// ABOUTME: Every load is kept per key, so React's use() receives the same promise on every render.

import loaderModule from 'virtual:codex/loaders'
import type { CodexLoaders } from './bundle'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import { registerBundle, registerTranslationBundle } from './register'

const loaders = loaderModule as CodexLoaders

/**
 * A chunk that would not load. After a deploy, the old content-hashed files are gone; offline,
 * nothing comes. The page offers a reload for this error, and for no other.
 */
export class CodexLoadError extends Error {
  constructor(what: string, options?: ErrorOptions) {
    super(`Could not load ${what}.`, options)
    this.name = 'CodexLoadError'
  }
}

/** Runs an import, turning its failure into a `CodexLoadError` that names what was being loaded. */
export function asLoadError<T>(what: string, load: () => Promise<T>): Promise<T> {
  return load().catch((cause: unknown) => {
    throw new CodexLoadError(what, { cause })
  })
}

const kept = new WeakMap<CodexLoaders, Map<string, Promise<void>>>()

/** One promise per key and per table, so a test's table never shares a load with the real one. */
function once(table: CodexLoaders, key: string, start: () => Promise<void>): Promise<void> {
  let byKey = kept.get(table)
  if (!byKey) {
    byKey = new Map()
    kept.set(table, byKey)
  }
  let promise = byKey.get(key)
  if (!promise) {
    promise = start()
    byKey.set(key, promise)
  }
  return promise
}

/** Every slug a page or a test can load: each dungeon, and each folder under `content/`. */
export const loadableSlugs = (table: CodexLoaders = loaders): string[] => Object.keys(table.dungeons)

function loadBase(slug: string, table: CodexLoaders): Promise<void> {
  return once(table, `base/${slug}`, async () => {
    const entry = table.dungeons[slug]
    if (!entry) throw new Error(`No dungeon "${slug}" to load.`)
    registerBundle((await asLoadError(slug, entry.base)).default)
  })
}

/**
 * Loads a dungeon for a reader of `locale`: its base, and that language's bundle unless it is the
 * default. The two are fetched at once.
 */
export function loadDungeon(slug: string, locale: Locale, table: CodexLoaders = loaders): Promise<void> {
  return once(table, `dungeon/${slug}/${locale}`, async () => {
    const translation = locale === DEFAULT_LOCALE ? undefined : table.dungeons[slug]?.locales[locale]
    await Promise.all([
      loadBase(slug, table),
      translation &&
        asLoadError(`${slug} (${locale})`, translation).then((module) => registerTranslationBundle(module.default)),
    ])
  })
}

/** Several dungeons at once — a season, for `/tips` — under one promise per list. */
export function loadDungeons(slugs: string[], locale: Locale, table: CodexLoaders = loaders): Promise<void> {
  return once(table, `dungeons/${slugs.join(',')}/${locale}`, async () => {
    await Promise.all(slugs.map((slug) => loadDungeon(slug, locale, table)))
  })
}
```

- [ ] **Step 8: Run the tests**

Run: `npm test -- src/build/codexData.test.ts src/lib/codex.test.ts`, then `npm test`, `npm run typecheck`, `npm run build`.
Expected: all PASS. (Nothing in the app imports `codex.ts` yet, so the build emits no codex chunk.)

- [ ] **Step 9: Commit** — subject `Serve each dungeon's data as a module of its own`; body: a page will load one dungeon rather than the codex; the plugin serves a base per dungeon and one module per translated language, and `loadDungeon` registers them, turning a failed import into the error the page will offer a reload for.

---

### Task 5: Home cards computed at build time

**Files:**
- Create: `src/lib/homeCards.ts`, `src/lib/homeCards.test.ts`
- Modify: `src/build/codexData.ts`, `src/lib/codex.ts`, `src/components/DungeonGrid.tsx`, `src/components/DungeonGrid.test.tsx`, `src/routes/Home.test.tsx` (only if it builds a `DungeonCard` by hand)

**Interfaces:**
- Consumes: `registerBundle`, `registerTranslationBundle` (Task 4); `readBaseBundle`, `readLocaleBundle`, `listSlugs` (Task 3).
- Produces: `interface HomeCard { written: number; total: number; timer?: string; summary?: string; bossCount: number; hasMobs: boolean }`; `type HomeCardTable = Record<string, Partial<Record<Locale, HomeCard>>>`; `homeCard(slug, locale): HomeCard`; `homeCards(): HomeCardTable`; module `virtual:codex/home-cards`; `getHomeCard(slug: string, locale: Locale): HomeCard | undefined` in `codex.ts`; `DungeonCard({ summary, card }: { summary: DungeonSummary; card: HomeCard })`.

- [ ] **Step 1: Write the failing test** — `src/lib/homeCards.test.ts`:

```ts
// ABOUTME: Tests what a home card shows — written cards, timer, summary, boss count — and the table the build writes out.
// ABOUTME: The table must equal what the app computes from its own stores, dungeon by dungeon and language by language.

import { describe, expect, it } from 'vitest'
import { contentProgress } from './content'
import { dungeonList, getDungeon } from './data'
import { homeCard, homeCards, type HomeCardTable } from './homeCards'

describe('homeCard', () => {
  it('counts the bosses the briefing lists, card ranks applied: three in Den of Nalorakk, where MDT flags four', () => {
    expect(dungeonList.find((d) => d.slug === 'den-of-nalorakk')!.bosses).toBe(4)
    expect(homeCard('den-of-nalorakk', 'en').bossCount).toBe(3)
  })

  it('counts the dungeon’s cards, written and to write, as the codex does', () => {
    const dungeon = getDungeon('altar-of-fangs')!
    const card = homeCard('altar-of-fangs', 'en')
    expect(card).toMatchObject(contentProgress('altar-of-fangs', [...new Set(dungeon.enemies.map((e) => e.id))], 'en'))
    expect(card.written).toBeGreaterThan(0)
    expect(card.hasMobs).toBe(true)
  })

  // Skipped once MDT populates every preview dungeon, like the end-to-end scenario on the same case.
  const empty = dungeonList.find((d) => d.mobCount === 0)
  it.skipIf(!empty)('says a dungeon MDT has not populated has no mobs', () => {
    expect(homeCard(empty!.slug, 'en')).toMatchObject({ hasMobs: false, written: 0, total: 0, bossCount: 0 })
  })
})

describe('virtual:codex/home-cards', () => {
  it('is what the app computes from its own stores, for every dungeon and language', async () => {
    const table = (await import('virtual:codex/home-cards')).default as HomeCardTable
    expect(table).toEqual(homeCards())
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- src/lib/homeCards.test.ts`
Expected: FAIL, `./homeCards` does not exist.

- [ ] **Step 3: Write `src/lib/homeCards.ts`**

Move the two comments from `DungeonCard` (the one on `summary.bosses`, the one on zero bosses) here, with the computation they explain:

```ts
// ABOUTME: What a dungeon's card on the home page shows, computed from the dungeon's data and cards.
// ABOUTME: The codexData plugin runs it at build time, so the home page reads a few numbers instead of every dungeon.

import { contentProgress, getDungeonContent } from './content'
import { dungeonList, getDungeon } from './data'
import { getHighlights } from './highlights'
import { LOCALES, type Locale } from './i18n/locales'

export interface HomeCard {
  /** Cards a reader of this language sees written, fallback included, out of the dungeon's mobs. */
  written: number
  total: number
  timer?: string
  summary?: string
  /**
   * Not `DungeonSummary.bosses`: that is written by the extraction out of MDT's `isBoss`, which
   * flags every unit appearing in an encounter and cannot see a card demoting one. This is the
   * same list the briefing shows, so the two pages cannot drift apart.
   */
  bossCount: number
  /** Zero bosses, zero packs and zero forces would read as data: a dungeon with no mob has none yet. */
  hasMobs: boolean
}

export type HomeCardTable = Record<string, Partial<Record<Locale, HomeCard>>>

export function homeCard(slug: string, locale: Locale): HomeCard {
  const summary = dungeonList.find((d) => d.slug === slug)
  const dungeon = getDungeon(slug)
  const content = getDungeonContent(slug, locale)
  const progress = dungeon
    ? contentProgress(slug, [...new Set(dungeon.enemies.map((e) => e.id))], locale)
    : { written: 0, total: 0 }
  return {
    ...progress,
    timer: content?.timer,
    summary: content?.summary,
    bossCount: getHighlights(slug, locale).bosses.length,
    hasMobs: (dungeon?.enemies.length ?? summary?.mobCount ?? 0) > 0,
  }
}

/** Every dungeon's card, in every language: what the plugin writes into `virtual:codex/home-cards`. */
export function homeCards(): HomeCardTable {
  return Object.fromEntries(
    dungeonList.map(({ slug }) => [slug, Object.fromEntries(LOCALES.map((locale) => [locale, homeCard(slug, locale)]))]),
  )
}
```

- [ ] **Step 4: Serve the module** — in `src/build/codexData.ts`:

```ts
import { homeCards } from '../lib/homeCards'
import { registerBundle, registerTranslationBundle } from '../lib/register'

/**
 * Registers every dungeon, in every language, with the build's own copy of the stores, for the
 * functions that span dungeons. Read afresh each time, so a development server never serves a
 * card as it was before an edit.
 */
function registerEverything(root: string): void {
  for (const slug of listSlugs(root)) {
    registerBundle(readBaseBundle(root, slug))
    for (const locale of TRANSLATED) registerTranslationBundle(readLocaleBundle(root, slug, locale))
  }
}
```

and in `load`, before the error: `if (kind === 'home-cards') { registerEverything(root); return asModule(homeCards()) }`. Update the plugin's second ABOUTME line to: `// ABOUTME: Also computes the home cards at build time, by running the app's own functions over every dungeon.`

If `npm test` now fails while Vite loads its config, a module the plugin reaches uses a browser-only API at module scope: report it, do not work around it.

- [ ] **Step 5: Read it in the browser** — in `src/lib/codex.ts`:

```ts
import homeCardModule from 'virtual:codex/home-cards'
import type { HomeCard, HomeCardTable } from './homeCards'

const homeCardTable = homeCardModule as HomeCardTable

/** A dungeon's home card in the reader's language, computed at build time. */
export const getHomeCard = (slug: string, locale: Locale): HomeCard | undefined => homeCardTable[slug]?.[locale]
```

- [ ] **Step 6: Switch `DungeonGrid` to it**

- `DungeonGrid` reads `const { locale } = useI18n()` and renders `<DungeonCard key={summary.slug} summary={summary} card={card} />` where `card = getHomeCard(summary.slug, locale)`; a slug with no summary or no card renders `null`.
- `DungeonCard({ summary, card })` drops `getDungeonContent`, `contentProgress`, `getHighlights` and `getDungeon`, and reads `card.bossCount`, `card.hasMobs`, `card.timer`, `card.summary`, `card.written`, `card.total` where it read `bosses`, `hasMobs`, `content?.timer`, `content?.summary`, `progress.written`, `progress.total`.
- Its doc comment becomes: `One dungeon's card. Its figures are handed in rather than looked up here so that a test can give it a dungeon MDT has not populated yet.`
- Remove the imports this leaves unused.

- [ ] **Step 7: Adapt the component tests**

In `src/components/DungeonGrid.test.tsx`, replace the `getDungeon` import and the `real` / `empty` constants with:

```tsx
import { getHomeCard } from '../lib/codex'

const real = getHomeCard(summary.slug, 'en')!
/**
 * A real card for a dungeon MDT lists before populating it. Kept even while a preview dungeon is
 * really empty: e2e/seasons.spec.ts skips its own scenario once MDT populates them all, and leaves
 * this sentence to this test.
 */
const empty = { ...real, hasMobs: false }
```

and pass `card={empty}` / `card={real}` where the tests passed `dungeon={empty}` / `dungeon={real}`. The French case passes `card={{ ...getHomeCard(summary.slug, 'fr')!, hasMobs: false }}`. Update the file's second ABOUTME line to `// ABOUTME: The map's failure is dispatched by hand (jsdom loads no image); the empty dungeon is a real card with its mobs turned off.` Check `Home.test.tsx` with `git grep -n "DungeonCard" src`; if it mounts `DungeonCard` itself, give it a `card` the same way.

- [ ] **Step 8: Run the tests**

Run: `npm test -- src/lib/homeCards.test.ts src/components/DungeonGrid.test.tsx src/routes/Home.test.tsx`, then `npm test`, `npm run typecheck`, `npm run build`.
Expected: all PASS.

- [ ] **Step 9: Commit** — subject `Compute the home cards at build time`; body: the home page needs a few numbers per dungeon, and computing them in the browser meant holding every dungeon; the plugin now runs the same functions over every dungeon at build time.

---

### Task 6: The search index, computed at build time and loaded by the palette

**Files:**
- Modify: `src/lib/search.ts`, `src/lib/bundle.ts`, `src/build/codexData.ts`, `src/lib/codex.ts`, `src/components/SearchPalette.tsx`, `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`, `src/lib/search.test.ts`, `src/components/SearchPalette.test.tsx`, `src/lib/codex.test.ts`, `src/build/codexData.test.ts`

**Interfaces:**
- Produces: `interface SearchEntry { slug: string; dungeonName: string; npcId: number; displayId?: number; label: string; folded: string[]; spells: IndexedSpell[]; threat?: Threat; rank?: Rank }`; exported `IndexedSpell`; `buildIndex(locale: Locale): SearchEntry[]`; `registerSearchIndex(locale: Locale, entries: SearchEntry[]): void`; `hasSearchIndex(locale: Locale): boolean`; `CodexLoaders.search: Partial<Record<Locale, CodexModule<SearchEntry[]>>>`; module `virtual:codex/search/<locale>`, chunk `assets/codex-search-<locale>-<hash>.js`; `loadSearchIndex(locale: Locale, loaders?: CodexLoaders): Promise<void>`; i18n key `load.loading`.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/search.test.ts`:

```ts
import { buildIndex } from './search'

describe('the index the build writes out', () => {
  it('is the one the app builds from its own stores, in each language', async () => {
    expect((await import('virtual:codex/search/en')).default).toEqual(buildIndex('en'))
    expect((await import('virtual:codex/search/fr')).default).toEqual(buildIndex('fr'))
  })
})
```

Add to `src/lib/codex.test.ts`:

```ts
describe('loadSearchIndex', () => {
  it('loads each language’s index once', async () => {
    expect(loadSearchIndex('fr')).toBe(loadSearchIndex('fr'))
    await expect(loadSearchIndex('fr')).resolves.toBeUndefined()
  })

  it('turns a failed import into a CodexLoadError', async () => {
    const failing: CodexLoaders = { dungeons: {}, search: { en: () => Promise.reject(new TypeError('offline')) } }
    await expect(loadSearchIndex('en', failing)).rejects.toBeInstanceOf(CodexLoadError)
  })
})
```

Every `CodexLoaders` object written in `codex.test.ts` gains `search: {}`. In `codexData.test.ts`, the loader-table test also checks `expect(Object.keys(loaders.search).sort()).toEqual([...LOCALES].sort())`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -- src/lib/search.test.ts src/lib/codex.test.ts src/build/codexData.test.ts`
Expected: FAIL — `buildIndex` and `loadSearchIndex` are not exported, `virtual:codex/search/en` is unknown.

- [ ] **Step 3: Make the index plain data** — in `src/lib/search.ts`:

- Rename `Entry` to the exported `SearchEntry` above and export `IndexedSpell`. `enemy: Enemy` gives way to `npcId: number` and `displayId?: number`; `buildIndex` fills them from `enemy.id` and `enemy.displayId`, and still folds `enemy.name` into `folded`.
- Replace `entry.enemy.id` with `entry.npcId` in `scoreById` and in the sort, and `entry.enemy.displayId` with `entry.displayId` in `toHit`. Drop the `Enemy` import if unused.
- Export `buildIndex`. Replace `indexCache` and `getIndex` with:

```ts
const indexes = new Map<Locale, SearchEntry[]>()

/** The palette registers the index the build wrote out for its language. */
export function registerSearchIndex(locale: Locale, entries: SearchEntry[]): void {
  indexes.set(locale, entries)
}

/** Indexes built here from the stores, for a language no index was registered for. */
const builtHere = new Map<Locale, SearchEntry[]>()

function getIndex(locale: Locale): SearchEntry[] {
  const held = indexes.get(locale) ?? builtHere.get(locale)
  if (held) return held
  const built = buildIndex(locale)
  builtHere.set(locale, built)
  return built
}
```

`builtHere` is kept apart from `indexes` so that `hasSearchIndex` (step 6) answers only for a registered index. Task 8 deletes it.

- The header's third paragraph becomes: `The index spans every dungeon, so it is built at build time — the codexData plugin runs buildIndex over every dungeon — and loaded when the palette opens. It is one per locale, because a mob's name and its spells' names both change with the language.`

- [ ] **Step 4: Serve it** — in `src/lib/bundle.ts`, add `search: Partial<Record<Locale, CodexModule<SearchEntry[]>>>` to `CodexLoaders` (`import type { SearchEntry } from './search'`). In `src/build/codexData.ts`:

- `loadersModule` adds, after `dungeons`, the line `  search: { ${LOCALES.map((locale) => `${JSON.stringify(locale)}: ${importOf(`search/${locale}`)}`).join(', ')} },`.
- `load` handles `kind === 'search' && rest.length === 1 && isLocale(rest[0])` with `registerEverything(root); return asModule(buildIndex(rest[0]))` (`import { buildIndex } from '../lib/search'`).
- The plugin's second ABOUTME line becomes `// ABOUTME: Also computes the home cards and the search index at build time, by running the app's own functions over every dungeon.`

- [ ] **Step 5: Load it** — in `src/lib/codex.ts`:

```ts
import { registerSearchIndex } from './search'

/** Loads the search index for a reader of `locale`, once. */
export function loadSearchIndex(locale: Locale, table: CodexLoaders = loaders): Promise<void> {
  return once(table, `search/${locale}`, async () => {
    const load = table.search[locale]
    if (!load) throw new Error(`No search index for "${locale}" to load.`)
    registerSearchIndex(locale, (await asLoadError(`the search index (${locale})`, load)).default)
  })
}
```

- [ ] **Step 6: The palette's field works while the index loads**

The palette does not suspend: a reader types as soon as it opens, and a suspended palette would swap the field out and lose the keystrokes. It starts the load on opening, shows "Loading…" where the results go, and searches once the index has arrived.

- Add to `en.ts`, in a new `// Loading` group after the shared ones: `'load.loading': 'Loading…',`. In `fr.ts`: `'load.loading': 'Chargement…',`.
- In `src/lib/search.ts`, add beside `registerSearchIndex`:

```ts
/** Whether the index for `locale` is registered, so the palette can search at once. */
export const hasSearchIndex = (locale: Locale): boolean => indexes.has(locale)
```

- In `SearchPalette.tsx`, add above `Palette`:

```tsx
/**
 * Starts loading the search index for `locale`, and says whether it has arrived. A failed load is
 * thrown at render, so the boundary around the app offers its reload.
 */
function useSearchIndex(locale: Locale): boolean {
  // Only set to re-render once the index arrives; `ready` is read from the store itself.
  const [, setArrived] = useState<Locale>()
  const [failure, setFailure] = useState<{ error: unknown }>()
  const ready = hasSearchIndex(locale)
  useEffect(() => {
    if (ready) return
    let current = true
    loadSearchIndex(locale).then(
      () => current && setArrived(locale),
      (error: unknown) => current && setFailure({ error }),
    )
    return () => {
      current = false
    }
  }, [locale, ready])
  if (failure) throw failure.error
  return ready
}
```

- In `Palette`, call `const ready = useSearchIndex(locale)` after `useI18n()`; compute `results` as `ready ? search(query, locale, currentSlug) : NO_RESULTS` (add `ready` to the `useMemo` dependencies), where `NO_RESULTS` is a module-level constant of the type `search()` returns with no hits — build it from that type, whatever its fields are. Where the result lists render, render instead, while `!ready && query.trim()`:

```tsx
<p role="status" className="px-4 py-6 text-center text-xs text-ink-400">
  {t('load.loading')}
</p>
```

- Import `useEffect` / `useState` if not already, `hasSearchIndex` from `../lib/search`, `loadSearchIndex` from `../lib/codex`, and `type Locale` from `../lib/i18n/locales`.

- [ ] **Step 7: Adapt `SearchPalette.test.tsx`**

The first test in the file to open the palette in a language now meets that language's index loading: its first query on the results becomes the `findBy` form, and the test becomes `async`. Later tests find the index registered and stay as they are. Add, as the file's first test, one that opens the palette, finds the search field at once, types a query the file's other tests use, sees `screen.getByRole('status')` read `Loading…`, then awaits the first result with `findBy`. Write it with the file's own mount, opening and query; name it `the field takes a query at once, and the results follow the index`.

- [ ] **Step 8: Run the tests**

Run: `npm test -- src/lib/search.test.ts src/lib/codex.test.ts src/build/codexData.test.ts src/components/SearchPalette.test.tsx`, then `npm test`, `npm run typecheck`, `npm run build`.
Expected: all PASS. The build now emits `assets/codex-search-en-*.js` and `assets/codex-search-fr-*.js`, and one chunk per dungeon and language (the palette imports `codex.ts`).

- [ ] **Step 9: Commit** — subject `Load the search index when the palette opens`; body: search spans every dungeon, so building its index in the browser meant holding all of them; the plugin builds it at build time with the same function, and the palette loads its language's index on opening.

---

### Task 7: Pages load their dungeon

**Files:**
- Create: `src/components/LoadBoundary.tsx`, `src/components/LoadBoundary.test.tsx`, `src/components/PageLoading.tsx`
- Modify: `src/App.tsx`, `src/routes/HighlightsPage.tsx`, `src/routes/DungeonPage.tsx`, `src/routes/TipsIndex.tsx`, `src/lib/data.ts`, `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`, `src/lib/i18n/context.tsx`, `src/components/DungeonGrid.tsx`; the tests of the pages and of `App`

**Interfaces:**
- Consumes: `loadDungeon`, `loadDungeons`, `asLoadError`, `CodexLoadError` (Task 4).
- Produces: `isDungeon(slug: string): boolean` in `data.ts`; `LoadBoundary({ resetKey, onReload?, children })`; `PageLoading()`; i18n keys `load.failed`, `load.reload`.

- [ ] **Step 1: Write the failing test** — `src/components/LoadBoundary.test.tsx`:

```tsx
// ABOUTME: Tests the boundary around every page: a load failure offers a reload, any other error goes on up.
// ABOUTME: Pages are stood in for by a component that throws, since the failure under test is the network's.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { Component, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodexLoadError } from '../lib/codex'
import { renderEn, renderFr } from '../test/render'
import LoadBoundary from './LoadBoundary'

afterEach(cleanup)

function Throws({ error }: { error: unknown }): never {
  throw error
}

/** Stands for whatever sits above the boundary, to see what it lets through. */
class Above extends Component<{ children: ReactNode }, { caught?: Error }> {
  state: { caught?: Error } = {}
  static getDerivedStateFromError(caught: Error) {
    return { caught }
  }
  render() {
    return this.state.caught ? <p>above: {this.state.caught.message}</p> : this.props.children
  }
}

describe('LoadBoundary', () => {
  it('offers a reload when a page would not load', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    let reloads = 0
    renderEn(
      <LoadBoundary resetKey="/d/kings-rest" onReload={() => reloads++}>
        <Throws error={new CodexLoadError('kings-rest')} />
      </LoadBoundary>,
    )
    expect(screen.getByRole('alert').textContent).toContain('A new version may have been published')
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reloads).toBe(1)
    expect(logged).toHaveBeenCalled()
    logged.mockRestore()
  })

  it('says so in French', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderFr(
      <LoadBoundary resetKey="/" onReload={() => {}}>
        <Throws error={new CodexLoadError('kings-rest')} />
      </LoadBoundary>,
    )
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy()
    logged.mockRestore()
  })

  it('lets any other error through, to whatever is above it', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderEn(
      <Above>
        <LoadBoundary resetKey="/">
          <Throws error={new Error('a bug')} />
        </LoadBoundary>
      </Above>,
    )
    expect(screen.getByText('above: a bug')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull()
    logged.mockRestore()
  })

  it('clears a failure when the address changes', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = renderEn(
      <LoadBoundary resetKey="/d/kings-rest" onReload={() => {}}>
        <Throws error={new CodexLoadError('kings-rest')} />
      </LoadBoundary>,
    )
    rerender(
      <LoadBoundary resetKey="/" onReload={() => {}}>
        <p>the next page</p>
      </LoadBoundary>,
    )
    expect(screen.getByText('the next page')).toBeTruthy()
    logged.mockRestore()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- src/components/LoadBoundary.test.tsx`
Expected: FAIL, `./LoadBoundary` does not exist.

- [ ] **Step 3: Add the strings** — `en.ts`, in the `// Loading` group:

```ts
  'load.failed': 'The codex could not load this page. A new version may have been published, or the connection dropped.',
  'load.reload': 'Reload',
```

`fr.ts`:

```ts
  'load.failed': 'Le codex n’a pas pu charger cette page. Une nouvelle version a peut-être été publiée, ou la connexion a été coupée.',
  'load.reload': 'Recharger',
```

- [ ] **Step 4: Write the boundary and the fallback**

`src/components/LoadBoundary.tsx`:

```tsx
// ABOUTME: Catches a page whose code or data would not load, and offers a reload instead of a blank screen.
// ABOUTME: Only a CodexLoadError stops here; any other error is a bug, and goes on up as it is.

import { Component, type ReactNode } from 'react'
import { CodexLoadError } from '../lib/codex'
import { useI18n } from '../lib/i18n/context'

interface Props {
  /** The page's address: a new one clears a failure, so the reader can leave the page that failed. */
  resetKey: string
  /** What the button does. Reloads the window unless a test hands it a recorder. */
  onReload?: () => void
  children: ReactNode
}

interface State {
  failed: boolean
  error: unknown
}

export default class LoadBoundary extends Component<Props, State> {
  state: State = { failed: false, error: undefined }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error }
  }

  componentDidUpdate(previous: Props) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false, error: undefined })
    }
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (!(this.state.error instanceof CodexLoadError)) throw this.state.error
    return <LoadFailed onReload={this.props.onReload ?? (() => window.location.reload())} />
  }
}

function LoadFailed({ onReload }: { onReload: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="mx-auto max-w-md px-6 py-16 text-center">
      <p className="text-sm text-ink-300">{t('load.failed')}</p>
      <button
        onClick={onReload}
        className="mt-4 rounded border border-gold-500/60 bg-gold-500/10 px-3 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20"
      >
        {t('load.reload')}
      </button>
    </div>
  )
}
```

`src/components/PageLoading.tsx`:

```tsx
// ABOUTME: What shows while a page's code or its dungeon's data is on its way: one quiet line.
// ABOUTME: Seen on a direct link; in-app navigation keeps the previous page on screen instead.

import { useI18n } from '../lib/i18n/context'

export default function PageLoading() {
  const { t } = useI18n()
  return (
    <p role="status" className="px-6 py-16 text-center text-sm text-ink-400">
      {t('load.loading')}
    </p>
  )
}
```

Run `npm test -- src/components/LoadBoundary.test.tsx`: PASS.

- [ ] **Step 5: Wire the app**

`src/App.tsx`:

```tsx
// ABOUTME: The route table: home, a dungeon's briefing, its codex (with a mob focused or not), and its route.
// ABOUTME: Wrapped in the search palette, a loading line, and a boundary that offers a reload when a page will not load.

import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Home from './routes/Home'
import HighlightsPage from './routes/HighlightsPage'
import TipsIndex from './routes/TipsIndex'
import LoadBoundary from './components/LoadBoundary'
import PageLoading from './components/PageLoading'
import { SearchProvider } from './components/SearchPalette'
import { asLoadError } from './lib/codex'

// The map, the route editor and the collaboration stack weigh more than the rest of the app
// together, and only this page uses them.
const DungeonPage = lazy(() => asLoadError('the dungeon page', () => import('./routes/DungeonPage')))

export default function App() {
  const { pathname } = useLocation()
  return (
    <LoadBoundary resetKey={pathname}>
      <SearchProvider>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            {/* …the seven routes, unchanged… */}
          </Routes>
        </Suspense>
      </SearchProvider>
    </LoadBoundary>
  )
}
```

Keep the seven `<Route>` lines exactly as they are today.

`src/lib/data.ts`, after `dungeonList`:

```ts
/** Whether a slug names a dungeon of the index — a page's test before it loads anything. */
export const isDungeon = (slug: string): boolean => dungeonList.some((d) => d.slug === slug)
```

`src/routes/HighlightsPage.tsx`: replace

```tsx
  const lookup = getLookup(slug)

  if (!lookup) return <UnknownDungeon />
```

with

```tsx
  if (!isDungeon(slug)) return <UnknownDungeon />
  use(loadDungeon(slug, locale))
  const lookup = getLookup(slug)!
```

`src/routes/DungeonPage.tsx`: the outer `DungeonPage` reads `const { locale } = useI18n()` after `useParams()`, then `if (!isDungeon(slug)) return <UnknownDungeon />`, then `use(loadDungeon(slug, locale))`, then returns `DungeonView` as today. `DungeonView` is unchanged.

`src/routes/TipsIndex.tsx`: `use(loadDungeons(season.dungeons, locale))` on the line before `getSeasonTips`.

Import `use` from `react`, `isDungeon` from `../lib/data` and `loadDungeon` / `loadDungeons` from `../lib/codex` where used.

`src/lib/i18n/context.tsx`: import `startTransition` from `react`, and in `setLocale` replace `setLocaleState(next)` with:

```ts
    // A transition, so a page that must first load its dungeon in the new language keeps showing
    // the old one until it can, rather than falling back to a loading line.
    startTransition(() => setLocaleState(next))
```

`src/components/DungeonGrid.tsx`: in `DungeonCard`, read `locale` from `useI18n()` and give the `Link`:

```tsx
      onPointerEnter={prefetch}
      onFocus={prefetch}
```

with, before the `return`:

```tsx
  // Starts the dungeon on the way as soon as the reader points at it. A failure is not reported
  // here: the load keeps it, and the page the click leads to shows it with its reload button.
  const prefetch = () => {
    loadDungeon(summary.slug, locale).catch(() => {})
  }
```

- [ ] **Step 6: Adapt the page tests**

Pages now suspend until their dungeon's promise settles, even when its data is registered already. In `src/routes/DungeonPage.test.tsx`, `src/routes/HighlightsPage.test.tsx`, `src/routes/TipsIndex.test.tsx` and `src/App.test.tsx`:

- wrap each mount's page element in `<Suspense fallback={null}>` (not needed where `<App />` is mounted, which has its own);
- make each test `async`, and turn the first query after each render or each navigation into its `findBy` form (`getByRole` → `await findByRole`, `getByText` → `await findByText`); later queries in the same test stay synchronous.

Add to `HighlightsPage.test.tsx`, above the test that renders French today (lines 54-57): the first French load of a dungeon in a file is what suspends. `at()` is the file's mount helper; `DungeonHeader` carries the `LocaleSwitcher`; Altar of Fangs has mobs to know (`highlights.test.ts` checks it).

```tsx
it('keeps the briefing on screen while French loads, then shows it in French', async () => {
  renderEn(at(`/d/${SLUG}`))
  expect(await screen.findByText('MOBS TO KNOW')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'FR' }))
  expect(screen.getByText('MOBS TO KNOW')).toBeTruthy()
  expect(await screen.findByText('MOBS À CONNAÎTRE')).toBeTruthy()
})
```

Import `fireEvent` from `@testing-library/react` if the file does not yet.

- [ ] **Step 7: Run everything**

Run: `npm test`, `npm run typecheck`, `npm run build`.
Expected: all PASS. The build emits a `DungeonPage-*.js` chunk.

- [ ] **Step 8: Commit** — subject `Load a page's dungeon when the page opens`; body: the briefing, the dungeon page and `/tips` now wait for their own dungeons behind a loading line, the dungeon page's code loads with it, and a page that cannot load offers a reload; the start-up load still registers everything, until the next commit removes it.

---

### Task 8: Stop loading everything at start-up

**Files:**
- Create: `src/test/load.ts`
- Delete: `src/lib/eager.ts`, `src/test/setup.ts`
- Modify: `vite.config.ts`, `src/main.tsx`, `src/lib/data.ts`, `src/lib/content.ts`, `src/lib/search.ts`, `src/lib/registration.test.ts`; every test file that fails once nothing is registered up front

**Interfaces:**
- Produces: `class DungeonNotLoadedError extends Error` in `data.ts`; `loadEverything(): Promise<void>` in `src/test/load.ts`.

- [ ] **Step 1: Write the failing tests** — add to `src/lib/registration.test.ts`:

```ts
import { loadDungeon } from './codex'
import { getDungeonContent } from './content'
import { DungeonNotLoadedError, getLookup } from './data'
import { search } from './search'

describe('a dungeon nobody loaded', () => {
  // No other test in this file loads Iron Docks or Sanguine Depths.
  it('makes the getters throw rather than answer nothing', () => {
    expect(() => getLookup('iron-docks')).toThrow(DungeonNotLoadedError)
    expect(() => getMobContent('iron-docks', 1)).toThrow(DungeonNotLoadedError)
    expect(() => getDungeonContent('iron-docks')).toThrow(DungeonNotLoadedError)
  })

  it('stays unreadable in French until its French bundle is loaded', async () => {
    await loadDungeon('sanguine-depths', 'en')
    expect(getLookup('sanguine-depths')).toBeDefined()
    expect(() => getDungeonContent('sanguine-depths', 'fr')).toThrow(DungeonNotLoadedError)
    await loadDungeon('sanguine-depths', 'fr')
    expect(() => getDungeonContent('sanguine-depths', 'fr')).not.toThrow()
  })

  it('leaves a slug that is no dungeon answering nothing', () => {
    expect(getLookup('nowhere')).toBeUndefined()
    expect(getMobContent('nowhere', 1)).toBeUndefined()
  })
})

describe('the search before its index is loaded', () => {
  it('throws rather than build an index from whatever is loaded', () => {
    expect(() => search('belcher', 'fr')).toThrow(/loadSearchIndex/)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test -- src/lib/registration.test.ts`
Expected: FAIL — `DungeonNotLoadedError` is not exported, and the getters answer from the start-up load.

- [ ] **Step 3: Remove the start-up load**

`git rm src/lib/eager.ts src/test/setup.ts`; remove `setupFiles` from `vite.config.ts`; remove `import './lib/eager'` and its comment from `src/main.tsx`.

- [ ] **Step 4: Make an unloaded dungeon an error**

`src/lib/data.ts`:

```ts
/**
 * A dungeon the codex knows, read before its bundle was loaded. Thrown rather than answered with
 * `undefined`: a mob with no entry still renders, so a missing load would show a page of empty
 * cards and report nothing.
 */
export class DungeonNotLoadedError extends Error {
  constructor(slug: string, locale?: Locale) {
    super(`Dungeon "${slug}"${locale ? ` in "${locale}"` : ''} was read before it was loaded: await loadDungeon() first.`)
    this.name = 'DungeonNotLoadedError'
  }
}

export function getDungeon(slug: string): Dungeon | undefined {
  const dungeon = dungeons.get(slug)
  if (!dungeon && isDungeon(slug)) throw new DungeonNotLoadedError(slug)
  return dungeon
}
```

and `getLookup` reads `const dungeon = getDungeon(slug)` where it read `dungeons.get(slug)`. `isDungeon` must be declared before use at call time only — it is a `const` arrow, so keep it above `getDungeon`.

`src/lib/content.ts`: keep `const registered = new Set<string>()` beside the stores; `registerCards` ends with `registered.add(`${slug}/${locale}`)`; add

```ts
/** A dungeon's cards read before they were loaded in that language — see `DungeonNotLoadedError`. */
function assertLoaded(slug: string, locale: Locale): void {
  if (!isDungeon(slug)) return
  if (!registered.has(`${slug}/${DEFAULT_LOCALE}`)) throw new DungeonNotLoadedError(slug)
  if (locale !== DEFAULT_LOCALE && !registered.has(`${slug}/${locale}`)) throw new DungeonNotLoadedError(slug, locale)
}
```

and call `assertLoaded(slug, locale)` as the first line of `getMobContent` and of `getDungeonContent` (`import { DungeonNotLoadedError, isDungeon } from './data'`).

`src/lib/search.ts`: delete `builtHere` and its comment; `getIndex` becomes

```ts
function getIndex(locale: Locale): SearchEntry[] {
  const held = indexes.get(locale)
  if (!held) throw new Error(`The search index for "${locale}" was read before it was loaded: await loadSearchIndex() first.`)
  return held
}
```

- [ ] **Step 5: The helper for sweeping tests** — `src/test/load.ts`:

```ts
// ABOUTME: Loads the codex in a test the way a page does: through the real loader and the plugin's real modules.
// ABOUTME: loadEverything is for suites that sweep every dungeon; a test reading one dungeon loads that one.

import { loadableSlugs, loadDungeon } from '../lib/codex'
import { LOCALES } from '../lib/i18n/locales'

export async function loadEverything(): Promise<void> {
  await Promise.all(loadableSlugs().flatMap((slug) => LOCALES.map((locale) => loadDungeon(slug, locale))))
}
```

- [ ] **Step 6: Migrate the failing tests**

Run `npm test`. Each file failing with `DungeonNotLoadedError` or `loadSearchIndex` gets a `beforeAll` (from `vitest`) at the top of the file:

- the file reads one or two dungeons, named by literal slugs → `beforeAll(() => Promise.all([loadDungeon('<slug>', 'en'), loadDungeon('<slug>', 'fr')]))`, listing each slug, French included only when the file renders or reads French;
- the file sweeps dungeons (a loop over `dungeonList`, a season, `content/`, the home cards' equality test, the search index's equality test) → `beforeAll(loadEverything)`;
- the file calls `search()` → `beforeAll(() => Promise.all([loadSearchIndex('en'), loadSearchIndex('fr')]))`.

Change no assertion. Repeat until `npm test` passes. If a failure is anything other than a missing load, stop and report it.

- [ ] **Step 7: Rewrite the comments that became false**

- `content.ts`, header: the sentence `Vite hot-reloads these modules: editing a .md updates the card without a rebuild.` becomes `In development, editing a .md reloads the page: the codexData plugin drops its modules and asks for a full reload.` The header also says cards are registered per dungeon and language by `registerCards`, when the dungeon is loaded.
- `search.ts`, header: drop anything implying the index is built in the browser.
- `data.ts`, header: as written in Task 2, it is now accurate; check it.

- [ ] **Step 8: Measure the build**

Run: `npm run build > <scratchpad>/build.txt 2>&1` and read it.
Expected: no `Some chunks are larger than 500 kB` warning. Record, for the pull request: the main `index-*.js` chunk (min and gzip), the `DungeonPage-*.js` chunk, the largest `codex-base-*`, the largest `codex-locale-fr-*`, `codex-search-en-*` and `codex-search-fr-*`. Then check that `yaml` ships nowhere: `grep -l "YAMLParseError" dist/assets/*.js` prints nothing. If the warning is still there, stop and report the chunk sizes. If a `codex-search-*` chunk passes 150 kB gzipped, report it too: the design's answer is to fold the names on load instead of storing them.

- [ ] **Step 9: Run everything**

Run: `npm test`, `npm run typecheck`.
Expected: PASS, output pristine.

- [ ] **Step 10: Commit** — subject `Stop loading every dungeon at start-up`; body: pages load their own dungeons, so the start-up load only hid a missing one; a dungeon read before it is loaded now throws, since a silent `undefined` would render a page of empty cards. Include the measured sizes in the body.

---

### Task 9: End-to-end proof

**Files:**
- Create: `e2e/loading.spec.ts`

- [ ] **Step 1: Write the scenarios**

```ts
// ABOUTME: Loading in a real browser: the home page fetches no dungeon, a dungeon fetches its own bundles, a lost chunk offers a reload.
// ABOUTME: Runs on the production build under the deployed sub-path, where chunk names and relative paths are real.

import { expect, test, type Page } from '@playwright/test'
import { APP } from './urls'

const SLUG = 'altar-of-fangs'
const NAME = 'Altar of Fangs'
const BASE_CHUNK = `/assets/codex-base-${SLUG}-`
const FRENCH_CHUNK = `/assets/codex-locale-fr-${SLUG}-`

/** Every URL the page requests from here on. */
function requests(page: Page): string[] {
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  return urls
}

test('the home page fetches no dungeon; pointing at a card starts its dungeon', async ({ page }) => {
  const urls = requests(page)
  await page.goto('./')
  // The home card's link, which HashRouter renders as `#/d/<slug>`.
  const card = page.locator(`a[href="#/d/${SLUG}"]`).first()
  await expect(card).toBeVisible()
  expect(urls.filter((url) => url.includes('/assets/codex-'))).toEqual([])

  await card.hover()
  await expect.poll(() => urls.some((url) => url.includes(BASE_CHUNK))).toBe(true)

  await card.click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
  expect(urls.some((url) => url.includes(FRENCH_CHUNK))).toBe(false)
})

test.describe('a French reader', () => {
  // The app picks its language from navigator.languages, which the context's locale sets.
  test.use({ locale: 'fr-FR' })

  test('fetches the dungeon’s base and its French bundle', async ({ page }) => {
    const urls = requests(page)
    await page.goto(`./#/d/${SLUG}`)
    await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
    expect(urls.some((url) => url.includes(BASE_CHUNK))).toBe(true)
    expect(urls.some((url) => url.includes(FRENCH_CHUNK))).toBe(true)
  })
})

test('a dungeon chunk gone after a deploy offers a reload, and the reload brings the page back', async ({ page }) => {
  // GitHub Pages answers 404 for a content-hashed file a newer deploy replaced.
  const gone = `**/assets/codex-base-${SLUG}-*.js`
  await page.route(gone, (route) => route.fulfill({ status: 404, body: 'Not Found' }))
  await page.goto(`./#/d/${SLUG}`)
  await expect(page.getByRole('alert')).toContainText('A new version may have been published')

  await page.unroute(gone)
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
})
```

Drop the `APP` import if nothing uses it. The briefing's `h1` is `lookup.dungeon.englishName` (`DungeonHeader.tsx:61`); check `NAME` against `englishName` in `dungeons.json`. The first scenario asserts that no French chunk loads, so it needs an English reader: if `playwright.config.ts` pins no `locale`, add `test.use({ locale: 'en-US' })` at the top of the file. The French `describe` overrides it.

- [ ] **Step 2: Watch them fail against the previous build, then pass**

Every scenario must be seen failing once (the testing skill's standard). Check out the parent of Task 8's commit into a throwaway worktree with a short path, build it, and run `npx playwright test e2e/loading.spec.ts` there: the first scenario must fail, since that build still fetches every dungeon from the home page. Then on this branch: `npm run build` and `npm run test:e2e`.
Expected: all scenarios PASS, the existing ones included. Redirect the output to a file (`npm run test:e2e > <scratchpad>/e2e.txt 2>&1`) and read it; the testing skill records one relay line that can appear and is not yours to chase.

- [ ] **Step 3: Commit** — subject `Prove in a browser that a page loads only its dungeon`; body: the jsdom tests cannot see the network; these scenarios hold the home page to fetching no dungeon, which is also what catches a return to eager imports, since Vite's warning fails nothing.

---

### Task 10: Documentation

**Files:**
- Modify: `CLAUDE.md`, `.claude/skills/testing/SKILL.md`, `.claude/skills/i18n/SKILL.md`, `.claude/skills/mdt-pipeline/SKILL.md`; `README.md`, `CONTRIBUTING.md` + `CONTRIBUTING.fr.md`, `docs/writing-cards.md` + `docs/writing-cards.fr.md` only where they say something now false

- [ ] **Step 1: `CLAUDE.md`**

- "Where things live" gains a row: `| \`src/build/\` | The \`codexData\` Vite plugin: serves each dungeon's data as lazily loaded modules, and computes the home cards and the search index at build time. | By hand |`.
- "Invariants not to break" gains two items:
  - `**A page loads only the dungeons it shows.** The main chunk holds code, \`seasons.json\`, \`dungeons.json\` and the home cards. A dungeon's data, cards and labels arrive through \`loadDungeon\` (\`src/lib/codex.ts\`): one base chunk per dungeon and one per translated language, served by the \`codexData\` plugin. A getter read before its dungeon is loaded throws rather than answering \`undefined\`.`
  - `**What the \`codexData\` plugin imports from \`src/lib/\` runs in Node.** No \`import.meta.glob\`, and no \`import.meta.env\` at module scope, in anything it reaches: Vite loads it with its config, so a violation breaks \`npm run build\` and \`npm test\`. Editing those files restarts the development server, since they are config dependencies.`

- [ ] **Step 2: `.claude/skills/testing/SKILL.md`**

- The opening paragraph's "the real `content/*.md` through `import.meta.glob`" becomes "the real `content/*.md` through the `codexData` plugin's modules".
- The Unit row adds `codex`, `homeCards`, `cardFile` and `src/build/bundles`, `src/build/codexData`; the Integration row adds `LoadBoundary`; the End-to-end row adds the three loading scenarios of `e2e/loading.spec.ts`; the list of e2e files adds `e2e/loading.spec.ts`.
- A new section, `## Loading the codex in a test`: the stores start empty in every test file; load what the test reads in a `beforeAll` — `loadDungeon(slug, locale)` for one dungeon, `loadEverything()` from `src/test/load.ts` for a sweep, `loadSearchIndex(locale)` before `search()`; a page suspends until its dungeon's promise settles, even with the data registered, so mount it under `<Suspense>` and reach it with `findBy`; `CodexLoaders` tables built in a test are the app's own format, served from the real bundles (`codex.test.ts`).

- [ ] **Step 3: `.claude/skills/i18n/SKILL.md`**

- The table's "When" cell for written content: `At build time (Vite glob)` becomes `At build time (\`codexData\` plugin)`.
- In "Adding a language", step 2 gains: `The \`codexData\` plugin then serves every dungeon a chunk for the new language with no change of its own.`

- [ ] **Step 4: `.claude/skills/mdt-pipeline/SKILL.md`**

In section 1, after the script table: `The app never ships \`spells.json\` or \`npcs.json\` whole. The \`codexData\` plugin (\`src/build/\`) hands each dungeon the labels of its own spells (the \`collectSpellIds\` rule) and creatures; a label no dungeon lists stays in the file, as \`mergeLabels\` intends, and ships nowhere.`

- [ ] **Step 5: The contributor documents**

Run `git grep -n -i "hot\|reload\|recharg\|glob\|bundle\|chunk" README.md CONTRIBUTING.md CONTRIBUTING.fr.md docs/writing-cards.md docs/writing-cards.fr.md`. Change only a sentence that is now false (for example one promising a card updates without the page reloading), in both files of a pair, in this commit.

- [ ] **Step 6: Commit** — subject `Document loading a dungeon when its page opens`; body: the invariants and skills described every dungeon as loaded up front, and the Node rule on what the plugin imports must be read before anyone breaks it.

---

### Task 11: Verify and open the pull request

- [ ] **Step 1:** `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` — all green, outputs read, the build without the chunk warning.
- [ ] **Step 2:** Open the built site with `npm run preview:e2e` in the browser pane: the home page, a briefing, a dungeon page in route mode, `/tips`, the palette, and the language switch on a dungeon page. Check the network panel shows codex chunks only for the dungeons visited.
- [ ] **Step 3:** Start `npm run dev`, open a briefing, change a word the page shows in one of that dungeon's cards under `content/`, and check the page reloads with it; then undo the edit. This is the plugin's `handleHotUpdate`, which no test reaches.
- [ ] **Step 4:** Push the branch and open the pull request against `main`. Its body: what changed and why, the before/after sizes (before: one chunk of 2,722.67 kB / 680.60 kB gzipped at 43ebc1f), the costs the design accepts, `Closes #69`, and the line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Write it to a scratch file and pass it with `--body-file`.
