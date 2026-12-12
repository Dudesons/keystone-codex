# Several seasons at once — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the codex carries several Mythic+ seasons — the current one leading everywhere, each past one frozen at its last extraction and folded away below it — with Season 2 as the only season when this lands.

**Architecture:** `scripts/config.mjs` lists `SEASONS` and names `CURRENT_SEASON`. `extract` reads only the current season from MDT and rebuilds archived seasons from their committed `<slug>.json`; a new pure module, `scripts/season-index.mjs`, writes `dungeons.json` (every dungeon, once per slug, current first) and a new `seasons.json`. In the app, `src/lib/seasons.ts` answers "which season is current, which dungeon is archived"; every function and page that shows archive behaviour takes the season list as a parameter defaulting to the real one, so tests can archive the real Season 2 before a real archive exists.

**Tech Stack:** Node ESM scripts (`scripts/*.mjs`), React 19 + TypeScript + Vite + Tailwind 4, Vitest 4 (`app` project, node and jsdom), Playwright.

**Spec:** [`docs/plans/2026-12-12-multi-season-design.md`](2026-12-12-multi-season-design.md). Read it first: this plan argues from it and does not repeat its reasons.

## Global Constraints

- Code, comments, commit messages and developer-facing errors in **English**. Every new code file starts with a two-line `// ABOUTME: ` header.
- Commits: imperative subject, no `feat:`/`fix:` prefix, body says **why**; end every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stage files **by name**, never `git add -u` / `-A`. **Never** `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. State any git flag and why before using it.
- Commit identity: `git config user.name` in this checkout reads `Damien`; the identity is `Damien Goldenberg <damdam.gold@gmail.com>`. Unless `git config user.name` already prints `Damien Goldenberg`, commit with `git -c user.name="Damien Goldenberg" commit …` (`-c` sets it for that one command only).
- **TDD, no mocks.** Tests read the real generated data and the real `content/`. The one built object allowed is a season list, through `withCurrentArchived()` (Task 4) — a season is our own format, not an external input. Watch every new test fail before making it pass.
- Component tests: `// @vitest-environment jsdom` pragma, their own `afterEach(cleanup)`, mount through `renderEn` / `renderFr` from `src/test/render.tsx`. Elements inside a closed `<details>` are reached with `querySelector` / `getByText`, not `getByRole`.
- i18n: every key goes into both `src/lib/i18n/en.ts` and `fr.ts` in the same task — `npm run typecheck` fails otherwise. **No game term is typed into a dictionary**: the expansion's name comes from the season data, like a dungeon's `englishName`.
- **Season 2 must not change on screen**, except the tab title ("Keystone Codex") and the `notInPool` message. `src/routes/Home.test.tsx`'s `'MIDNIGHT · SEASON 2'` assertion stays as it is and must keep passing.
- **Only the current season is read from MDT. An archived season is never re-extracted.** Run no `npm run data` or `npm run fetch:assets` anywhere in this plan; Task 2 runs `npm run extract` once, Task 3 runs `npm run build:maps` and `npm run scaffold` once each.
- Shell, on this machine: prefix node and npm with `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied — delete with `node -e "require('fs').unlinkSync('<path>')"`. Edit code with the Edit/Write tools, never with inline `sed` or `node -e`. One action per Bash call, no `cd` inside a compound command.
- Run one test file with `npx vitest run <path>`; the whole suite with `npm test`.
- Work happens on branch `multi-season-design` (it already holds the design doc and this plan).

---

## File map

| File | Responsibility |
| --- | --- |
| `scripts/generated-dungeons.mjs` (new) | Reads the extracted `<slug>.json` files back out of `src/data/generated/`. |
| `scripts/season-index.mjs` (new) | Pure: validates the season list; builds `dungeons.json` and `seasons.json`; finds orphans; picks the current season's rows. |
| `scripts/config.mjs` | `SEASONS`, `CURRENT_SEASON`, `MDT_FOLDER` replace `SEASON_DUNGEONS` and `MDT_EXPANSION`. |
| `scripts/extract-mdt.mjs` | Extracts the current season; rebuilds the indexes through `season-index.mjs`; stamps `mdtVersion`. |
| `scripts/map-cache.mjs` | Gains `carryDigests`. |
| `scripts/build-maps.mjs`, `scripts/scaffold-content.mjs`, `scripts/mdt-report.mjs` | Cover the current season only. |
| `src/data/generated/seasons.json` (new, generated) | `[{ id, expansion, number, current, dungeons: [slug…] }]`. |
| `src/lib/types.ts` | `Season`; `Dungeon.mdtVersion`. |
| `src/lib/seasons.ts` (new) | `seasonList`, `currentSeason`, `archivedSeasons`, `isArchived`, `archivedSeasonOf`. |
| `src/test/seasons.ts` (new) | `withCurrentArchived()` — the test season list. |
| `src/components/DungeonGrid.tsx` (new) | The home page's dungeon cards, for any list of slugs. |
| `src/components/ArchivedSeason.tsx` (new) | A past season folded under its name; used by Home and TipsIndex. |
| `src/components/ArchiveBanner.tsx` (new) | The strip on an archived dungeon's pages. |
| `src/routes/Home.tsx`, `src/routes/TipsIndex.tsx`, `src/lib/tipIndex.ts`, `src/lib/search.ts`, `src/components/SearchPalette.tsx`, `src/components/DungeonHeader.tsx`, `src/components/map/DungeonMap.tsx` | Season-aware. |
| `index.html`, `README.md`, `CLAUDE.md`, `.claude/skills/{mdt-pipeline,mdt-update,testing}/SKILL.md`, `relay/src/index.js` | Title and documentation. |

---

### Task 1: The season index, as a pure module

**Files:**
- Create: `scripts/generated-dungeons.mjs`
- Create: `scripts/season-index.mjs`
- Test: `scripts/season-index.test.mjs`

**Interfaces:**
- Consumes: `summarise(dungeon)` from `scripts/mdt-dungeon.mjs` (returns `{ clones, packs, bosses, forces }`); `GENERATED_DIR` from `scripts/config.mjs`.
- Produces:
  - `readGeneratedDungeons(dir = GENERATED_DIR): Dungeon[]` — every `<slug>.json` with an `enemies` array, sorted by slug.
  - `validateSeasons(seasons, currentId): void` — throws on a bad list.
  - `orderSeasons(seasons, currentId): Season[]` — current first, then the others most recent first (`seasons` is written oldest first).
  - `summaryRow(dungeon): Row` — one `dungeons.json` row, keys `slug, englishName, mdtIndex, mapID, totalCount, bosses, mobCount, packCount, textureFolder` in that order.
  - `buildSeasonIndex(seasons, currentId, byFile: Map<string, Dungeon>): { index: Row[], seasons: SeasonRow[] }` where `SeasonRow = { id, expansion, number, current, dungeons: slug[] }`.
  - `findOrphans(dungeons, seasons): string[]` — slugs of dungeons whose `file` no season lists.
  - `currentRows(index: Row[], seasonRows: SeasonRow[]): Row[]` — the current season's rows, in index order.
  - A config season is `{ id, expansion, number, mdtFolder, dungeons: string[] }`, `dungeons` being MDT `.lua` file names.

- [ ] **Step 1: Write the failing tests**

Create `scripts/season-index.test.mjs`:

```js
// ABOUTME: Tests the dungeon and season index builder against the real extracted dungeons.
// ABOUTME: Only the season lists around them are built here; the dungeons are the committed ones.

import { describe, expect, it } from 'vitest'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import {
  buildSeasonIndex,
  currentRows,
  findOrphans,
  orderSeasons,
  summaryRow,
  validateSeasons,
} from './season-index.mjs'

/** The committed dungeons, by the MDT file each was extracted from. */
const dungeons = readGeneratedDungeons()
const byFile = new Map(dungeons.map((d) => [d.file, d]))
const files = dungeons.map((d) => d.file)
const slugOf = (file) => byFile.get(file).slug

/** A season over real files; only the wrapper is ours. */
const season = (id, number, dungeonFiles) => ({
  id,
  expansion: 'Midnight',
  number,
  mdtFolder: 'Midnight',
  dungeons: dungeonFiles,
})

describe('readGeneratedDungeons', () => {
  it('finds every extracted dungeon, each naming the file it came from', () => {
    expect(dungeons.length).toBeGreaterThan(2)
    for (const d of dungeons) {
      expect(d.slug).toBeTruthy()
      expect(d.file).toBeTruthy()
      expect(Array.isArray(d.enemies)).toBe(true)
    }
  })
})

describe('validateSeasons', () => {
  it('accepts a well-formed list', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a')).not.toThrow()
  })

  it('refuses a current season that names no season', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'b')).toThrow(/CURRENT_SEASON is "b"/)
  })

  it('refuses two seasons sharing an id', () => {
    expect(() => validateSeasons([season('a', 1, files), season('a', 2, files)], 'a')).toThrow(
      /share the id "a"/,
    )
  })

  it('refuses a season listing one file twice', () => {
    expect(() => validateSeasons([season('a', 1, [files[0], files[0]])], 'a')).toThrow(
      new RegExp(`lists ${files[0]} twice`),
    )
  })
})

describe('orderSeasons', () => {
  it('puts the current season first, then the others most recent first', () => {
    const list = [season('s1', 1, []), season('s2', 2, []), season('s3', 3, [])]
    expect(orderSeasons(list, 's2').map((s) => s.id)).toEqual(['s2', 's3', 's1'])
  })
})

describe('summaryRow', () => {
  it('summarises a dungeon in the shape dungeons.json has always had', () => {
    const row = summaryRow(dungeons[0])
    expect(Object.keys(row)).toEqual([
      'slug',
      'englishName',
      'mdtIndex',
      'mapID',
      'totalCount',
      'bosses',
      'mobCount',
      'packCount',
      'textureFolder',
    ])
    expect(row.mobCount).toBe(dungeons[0].enemies.length)
  })
})

describe('buildSeasonIndex', () => {
  const [a, b, c, ...rest] = files

  it('lists the current season first, in its own order', () => {
    const { index } = buildSeasonIndex(
      [season('old', 1, [c, ...rest]), season('new', 2, [b, a])],
      'new',
      byFile,
    )
    expect(index.map((r) => r.slug).slice(0, 2)).toEqual([slugOf(b), slugOf(a)])
    expect(index).toHaveLength(files.length)
  })

  it('writes one row per season, current first, naming dungeons by slug', () => {
    const { seasons } = buildSeasonIndex([season('old', 1, [c]), season('new', 2, [a, b])], 'new', byFile)
    expect(seasons).toEqual([
      { id: 'new', expansion: 'Midnight', number: 2, current: true, dungeons: [slugOf(a), slugOf(b)] },
      { id: 'old', expansion: 'Midnight', number: 1, current: false, dungeons: [slugOf(c)] },
    ])
  })

  it('keeps one entry for a dungeon two seasons share, and lists it in both', () => {
    const built = buildSeasonIndex([season('old', 1, [a, b]), season('new', 2, [b, c])], 'new', byFile)
    expect(built.index.map((r) => r.slug)).toEqual([slugOf(b), slugOf(c), slugOf(a)])
    expect(built.seasons[1].dungeons).toEqual([slugOf(a), slugOf(b)])
  })

  it('refuses an archived season whose dungeon file is gone', () => {
    expect(() =>
      buildSeasonIndex([season('old', 1, ['NoSuchDungeon']), season('new', 2, [a])], 'new', byFile),
    ).toThrow(/Season "old" lists NoSuchDungeon/)
  })

  it('refuses two dungeons that share an MDT index', () => {
    const original = byFile.get(a)
    const withTwin = new Map([...byFile, ['Twin', { ...original, slug: 'twin', file: 'Twin' }]])
    expect(() => buildSeasonIndex([season('s', 1, [a, 'Twin'])], 's', withTwin)).toThrow(
      new RegExp(`share MDT index ${original.mdtIndex}`),
    )
  })

  it('validates the season list before reading it', () => {
    expect(() => buildSeasonIndex([season('a', 1, [a])], 'nope', byFile)).toThrow(/CURRENT_SEASON/)
  })
})

describe('findOrphans', () => {
  it('names a dungeon whose file no season lists', () => {
    const [first, ...others] = files
    expect(findOrphans(dungeons, [season('s', 1, others)])).toEqual([slugOf(first)])
  })

  it('names nothing when every file is listed', () => {
    expect(findOrphans(dungeons, [season('s', 1, files)])).toEqual([])
  })
})

describe('currentRows', () => {
  it('keeps the current season’s rows only, in index order', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('new', 2, [files[0], files[1]])],
      'new',
      byFile,
    )
    expect(currentRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })
})
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs`
Expected: FAIL — `Failed to load url ./generated-dungeons.mjs` (the modules do not exist).

- [ ] **Step 3: Write `scripts/generated-dungeons.mjs`**

```js
// ABOUTME: Reads the extracted dungeon files back out of src/data/generated/.
// ABOUTME: An archived season is rebuilt from these, since it is never re-read from MDT.

import fs from 'node:fs'
import path from 'node:path'
import { GENERATED_DIR } from './config.mjs'

/**
 * Every `<slug>.json` in the directory, sorted by slug.
 *
 * A dungeon file is recognised the way `src/lib/data.ts` recognises one — by its `enemies`
 * list — so `dungeons.json`, `seasons.json`, `spells.json`, `npcs.json` and `mdt.json` are left
 * out without being named.
 */
export function readGeneratedDungeons(dir = GENERATED_DIR) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')))
    .filter((data) => Array.isArray(data?.enemies))
    .sort((a, b) => a.slug.localeCompare(b.slug))
}
```

- [ ] **Step 4: Write `scripts/season-index.mjs`**

```js
// ABOUTME: Builds dungeons.json and seasons.json from the season list and the extracted dungeons.
// ABOUTME: Pure: extract-mdt.mjs reads and writes, this decides what the two indexes hold.

import { summarise } from './mdt-dungeon.mjs'

/**
 * Refuses a season list the rest of the pipeline could only misread.
 *
 * Checked before anything is written, so a typo in `scripts/config.mjs` costs an error message
 * rather than half an extraction.
 */
export function validateSeasons(seasons, currentId) {
  const ids = new Set()
  for (const season of seasons) {
    if (ids.has(season.id)) throw new Error(`Two seasons share the id "${season.id}".`)
    ids.add(season.id)
    const files = new Set()
    for (const file of season.dungeons) {
      if (files.has(file)) throw new Error(`Season "${season.id}" lists ${file} twice.`)
      files.add(file)
    }
  }
  if (!ids.has(currentId)) {
    throw new Error(`CURRENT_SEASON is "${currentId}", which names no season in SEASONS.`)
  }
}

/** The current season first, then the others most recent first. `seasons` is written oldest first. */
export function orderSeasons(seasons, currentId) {
  const current = seasons.find((s) => s.id === currentId)
  const others = seasons.filter((s) => s.id !== currentId).reverse()
  return [current, ...others]
}

/**
 * One row of `dungeons.json`.
 *
 * The keys are listed in the order the file has always had them: `JSON.stringify` keeps
 * insertion order, and a reordered key would show as a diff on every row of a re-extraction that
 * changed nothing.
 */
export function summaryRow(dungeon) {
  const stats = summarise(dungeon)
  return {
    slug: dungeon.slug,
    englishName: dungeon.englishName,
    mdtIndex: dungeon.mdtIndex,
    mapID: dungeon.mapID,
    totalCount: dungeon.totalCount,
    bosses: stats.bosses,
    mobCount: dungeon.enemies.length,
    packCount: stats.packs,
    textureFolder: dungeon.textureFolder,
  }
}

/**
 * The contents of `dungeons.json` and `seasons.json`.
 *
 * `byFile` maps an MDT file name to its extracted dungeon: fresh from MDT for the current season,
 * read back from `src/data/generated/` for an archived one. A dungeon two seasons share gets one
 * row, written where its first season puts it — the current season comes first, so a returning
 * dungeon sits with the current season and carries its newest data.
 */
export function buildSeasonIndex(seasons, currentId, byFile) {
  validateSeasons(seasons, currentId)

  const index = []
  const indexed = new Set()
  const slugByMdtIndex = new Map()

  const seasonRows = orderSeasons(seasons, currentId).map((season) => {
    const slugs = season.dungeons.map((file) => {
      const dungeon = byFile.get(file)
      if (!dungeon) {
        throw new Error(
          `Season "${season.id}" lists ${file}, but src/data/generated/ holds no dungeon extracted from it.\n` +
            `An archived season is never re-extracted: restore the file from git history rather than ` +
            `dropping it from the list.`,
        )
      }
      if (!indexed.has(dungeon.slug)) {
        // `slugForMdtIndex` in src/lib/mdt/route.ts takes the first match: a shared index would
        // silently import a route into the wrong dungeon.
        const other = slugByMdtIndex.get(dungeon.mdtIndex)
        if (other) {
          throw new Error(
            `${other} and ${dungeon.slug} share MDT index ${dungeon.mdtIndex}: ` +
              `a route naming it could only ever import into one of them.`,
          )
        }
        slugByMdtIndex.set(dungeon.mdtIndex, dungeon.slug)
        indexed.add(dungeon.slug)
        index.push(summaryRow(dungeon))
      }
      return dungeon.slug
    })
    return {
      id: season.id,
      expansion: season.expansion,
      number: season.number,
      current: season.id === currentId,
      dungeons: slugs,
    }
  })

  return { index, seasons: seasonRows }
}

/**
 * Slugs of extracted dungeons that no season lists.
 *
 * Warned about, never deleted: a file nobody lists may be a season someone forgot to add, and it
 * cannot be re-extracted once MDT has moved on.
 */
export function findOrphans(dungeons, seasons) {
  const listed = new Set(seasons.flatMap((s) => s.dungeons))
  return dungeons.filter((d) => !listed.has(d.file)).map((d) => d.slug)
}

/** The rows of `dungeons.json` that belong to the current season of `seasons.json`, in index order. */
export function currentRows(index, seasonRows) {
  const current = new Set(seasonRows.find((s) => s.current).dungeons)
  return index.filter((row) => current.has(row.slug))
}
```

- [ ] **Step 5: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs`
Expected: PASS, every test, no output besides Vitest's own.

- [ ] **Step 6: Commit**

```bash
git add scripts/generated-dungeons.mjs scripts/season-index.mjs scripts/season-index.test.mjs
git commit -F - <<'EOF'
Build the dungeon and season indexes in a module of their own

extract-mdt.mjs runs its job at import, so whatever it decides about the
index cannot be tested. Several seasons make that decision worth testing:
which dungeons come first, what a shared dungeon becomes, and which
season lists are refused before anything is written.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: Seasons in the config, and an extraction that respects them

**Files:**
- Modify: `scripts/config.mjs:1-2` (ABOUTME) and `:34-51` (`MDT_EXPANSION`, `SEASON_DUNGEONS`)
- Modify: `scripts/extract-mdt.mjs` (whole file)
- Modify: `scripts/build-maps.mjs:22,43` (the `MDT_EXPANSION` import disappears, so the rename has to land with it)
- Test: `scripts/generated-index.test.mjs` (new)
- Generated: `src/data/generated/seasons.json` (new), `src/data/generated/{altar-of-fangs,den-of-nalorakk,kings-rest,murder-row,ruby-life-pools,temple-of-sethraliss,the-blinding-vale,voidscar-arena}.json`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces: `SEASONS`, `CURRENT_SEASON`, `MDT_FOLDER` exported from `scripts/config.mjs`; `src/data/generated/seasons.json`; a `mdtVersion` string on every `<slug>.json`, right after `file`.

- [ ] **Step 1: Write the failing test**

Create `scripts/generated-index.test.mjs`:

```js
// ABOUTME: Checks the committed indexes against the committed dungeon files and the season list.
// ABOUTME: A hand edit, or an extraction that skipped its index, fails here rather than on the site.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CURRENT_SEASON, GENERATED_DIR, SEASONS } from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { buildSeasonIndex, findOrphans } from './season-index.mjs'

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(GENERATED_DIR, name), 'utf8'))
const dungeons = readGeneratedDungeons()

describe('The committed indexes', () => {
  it('are what the season list and the dungeon files rebuild', () => {
    const built = buildSeasonIndex(SEASONS, CURRENT_SEASON, new Map(dungeons.map((d) => [d.file, d])))
    expect(built.index).toEqual(readJson('dungeons.json'))
    expect(built.seasons).toEqual(readJson('seasons.json'))
  })

  it('leave no extracted dungeon outside every season', () => {
    expect(findOrphans(dungeons, SEASONS)).toEqual([])
  })

  it('record which MDT release every dungeon came out of', () => {
    for (const d of dungeons) expect(d.mdtVersion, d.slug).toMatch(/^\d+\.\d+/)
  })
})
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/generated-index.test.mjs`
Expected: FAIL — `SEASONS` is not exported by `config.mjs` yet.

- [ ] **Step 3: Replace the single-season config**

In `scripts/config.mjs`, change the second ABOUTME line to:

```js
// ABOUTME: Holds MDT_CANDIDATES, SEASONS, WOWHEAD_LOCALES and MDT's coordinate geometry.
```

Replace everything from `/** Folder holding the current expansion's dungeon data, inside MDT. */` down to the closing `]` of `SEASON_DUNGEONS` with:

```js
/**
 * Every season the codex carries, oldest first: append a new season, never reorder.
 *
 * `dungeons` are MDT's .lua file names; everything else — dungeon index, total forces, mapID —
 * is read from those files. Nothing else is hardcoded here. `expansion` is the expansion's
 * English name, shown as written, as dungeon names are: it is a game term, and no game term is
 * typed into the i18n dictionaries. `mdtFolder` is the folder inside MDT holding the files.
 *
 * Only the current season is ever read from MDT. Every other season is archived: rebuilt from
 * its committed src/data/generated/<slug>.json, and never re-extracted.
 */
export const SEASONS = [
  {
    // Started 2026-08-18.
    id: 'midnight-2',
    expansion: 'Midnight',
    number: 2,
    mdtFolder: 'Midnight',
    dungeons: [
      'AltarOfFangs',
      'MurderRow',
      'DenOfNalorakk',
      'TheBlindingVale',
      'VoidscarArena',
      'KingsRest',
      'TempleOfSethraliss',
      'RubyLifePools',
    ],
  },
]

/** The season the app leads with, and the only one `npm run data` reads from MDT. */
export const CURRENT_SEASON = 'midnight-2'

/**
 * The folder inside MDT the current season is read from. The MDT_EXPANSION environment variable
 * overrides it, and only it: an archived season is never read from MDT at all. `extract-mdt.mjs`
 * validates CURRENT_SEASON before using this.
 */
export const MDT_FOLDER =
  process.env.MDT_EXPANSION || SEASONS.find((s) => s.id === CURRENT_SEASON)?.mdtFolder
```

- [ ] **Step 4: Rewrite `scripts/extract-mdt.mjs`**

Replace the whole file with:

```js
// ABOUTME: Extracts MDT's dungeon .lua files into versioned JSON under src/data/generated/.
// ABOUTME: Reads and writes only; the parsing lives in mdt-dungeon.mjs, the indexes in season-index.mjs.

/**
 * Extracts MDT's dungeon data into versioned JSON.
 *
 * The app never reads the WoW install at runtime: this script is the only bridge between
 * `D:\jeux\...\MythicDungeonTools\Midnight\*.lua` and `src/data/generated/`. Re-run it when
 * MDT is updated (`npm run extract`).
 *
 * Only the current season is read from MDT. Every other season is archived: its dungeons are
 * rebuilt into the indexes from their committed `<slug>.json` and never re-extracted — the MDT
 * that knew them may not know them any more.
 *
 * Reading and writing live here; the parsing lives in mdt-dungeon.mjs, where it can be tested
 * against a committed fixture without a WoW install.
 */

import fs from 'node:fs'
import path from 'node:path'
import { CURRENT_SEASON, GENERATED_DIR, MDT_FOLDER, MDT_PATH, SEASONS } from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { parseDungeon, summarise } from './mdt-dungeon.mjs'
import { parseTocVersion } from './mdt-version.mjs'
import { buildSeasonIndex, findOrphans, validateSeasons } from './season-index.mjs'

function readDungeonSource(file) {
  const full = path.join(MDT_PATH, MDT_FOLDER, `${file}.lua`)
  if (!fs.existsSync(full)) {
    throw new Error(
      `MDT file not found: ${full}\n` +
        `Check that MDT is installed, or override MDT_PATH / MDT_EXPANSION.`,
    )
  }
  return fs.readFileSync(full, 'utf8')
}

/**
 * The addon version, for the record.
 *
 * Nothing else in the repository says which MDT produced the generated files, which is what
 * makes an update impossible to name afterwards. A `.toc` we cannot read costs a warning, never
 * the extraction: this is provenance, not data.
 */
function readAddonVersion() {
  const toc = path.join(MDT_PATH, 'MythicDungeonTools.toc')
  if (!fs.existsSync(toc)) {
    console.warn(`  ! ${toc} not found: MDT version recorded as null`)
    return null
  }
  const version = parseTocVersion(fs.readFileSync(toc, 'utf8'))
  if (!version) console.warn(`  ! no "## Version:" line in ${toc}: recorded as null`)
  return version
}

function main() {
  // Before anything is written: a malformed season list must not leave half an extraction.
  validateSeasons(SEASONS, CURRENT_SEASON)
  fs.mkdirSync(GENERATED_DIR, { recursive: true })

  // Read first, because every dungeon file written below records it.
  const version = readAddonVersion()
  const current = SEASONS.find((s) => s.id === CURRENT_SEASON)

  const byFile = new Map()
  for (const file of current.dungeons) {
    const { slug, file: name, ...rest } = parseDungeon(readDungeonSource(file), file)
    // Beside the identity rather than after a thousand lines of enemies, where nobody would look.
    const dungeon = { slug, file: name, mdtVersion: version, ...rest }
    const stats = summarise(dungeon)

    fs.writeFileSync(
      path.join(GENERATED_DIR, `${dungeon.slug}.json`),
      JSON.stringify(dungeon, null, 1),
      'utf8',
    )

    // The reachable force total must cover the required total, otherwise extraction missed something.
    const coverage = dungeon.totalCount ? Math.round((stats.forces / dungeon.totalCount) * 100) : 0
    const flag = coverage < 100 ? '  <-- not enough forces' : ''
    console.log(
      `${dungeon.englishName.padEnd(22)} idx=${String(dungeon.mdtIndex).padEnd(4)} ` +
        `mobs=${String(dungeon.enemies.length).padStart(3)} clones=${String(stats.clones).padStart(4)} ` +
        `packs=${String(stats.packs).padStart(3)} boss=${stats.bosses} ` +
        `forces=${stats.forces}/${dungeon.totalCount} (${coverage}%)${flag}`,
    )

    byFile.set(file, dungeon)
  }

  // Every other season is archived: rebuilt from what was committed, never from MDT.
  const generated = readGeneratedDungeons()
  for (const dungeon of generated) {
    if (!byFile.has(dungeon.file)) byFile.set(dungeon.file, dungeon)
  }
  for (const slug of findOrphans(generated, SEASONS)) {
    console.warn(`  ! src/data/generated/${slug}.json belongs to no season: left in place, not indexed`)
  }

  const { index, seasons } = buildSeasonIndex(SEASONS, CURRENT_SEASON, byFile)
  fs.writeFileSync(path.join(GENERATED_DIR, 'dungeons.json'), JSON.stringify(index, null, 2), 'utf8')
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'seasons.json'),
    `${JSON.stringify(seasons, null, 2)}\n`,
    'utf8',
  )
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'mdt.json'),
    `${JSON.stringify({ version, expansion: MDT_FOLDER }, null, 2)}\n`,
    'utf8',
  )
  console.log(
    `\n${current.dungeons.length} dungeons extracted, ${index.length} indexed, in ` +
      `${path.relative(process.cwd(), GENERATED_DIR)}`,
  )
  console.log(`MDT ${version ?? 'version unknown'} / ${MDT_FOLDER}`)
}

main()
```

- [ ] **Step 5: Follow the rename into `scripts/build-maps.mjs`**

Line 22 becomes:

```js
import { GENERATED_DIR, MDT_FOLDER, MDT_GEOMETRY, MDT_PATH, PUBLIC_DIR } from './config.mjs'
```

Line 43 becomes:

```js
  const tileDir = path.join(MDT_PATH, MDT_FOLDER, 'Textures', dungeon.textureFolder)
```

Then check nothing else still names the old exports — Grep for `SEASON_DUNGEONS|MDT_EXPANSION` over `scripts/`, `src/`, `e2e/`. Expected: only `MDT_EXPANSION` inside `scripts/config.mjs` (the environment variable) and inside the error message in `extract-mdt.mjs`.

- [ ] **Step 6: Check the installed MDT is the release Season 2 was extracted from**

Run: `grep '^## Version' "/d/jeux/World of Warcraft/_retail_/Interface/AddOns/MythicDungeonTools/MythicDungeonTools.toc"`
Expected: `## Version: 6.3.35` — the version in `src/data/generated/mdt.json`.
**If it prints anything else, STOP and report.** MDT has been updated since Season 2's last extraction; running `extract` now would fold an MDT update into this refactor, which the `mdt-update` skill forbids.

Run: `git status --short src/data/generated/`
Expected: empty. If not, STOP and report: the `mdt-update` skill calls an uncommitted `src/data/generated/` a one-way door.

- [ ] **Step 7: Re-extract**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run extract`
Expected: eight dungeon lines each ending `(100%)` with no `<-- not enough forces`, then `8 dungeons extracted, 8 indexed, in src/data/generated` and `MDT 6.3.35 / Midnight`. No `belongs to no season` warning.

- [ ] **Step 8: Check the extraction changed nothing but what it was meant to**

Run: `git status --short src/data/generated/`
Expected: exactly the eight `<slug>.json` as modified (` M`) and `seasons.json` as untracked (`??`). **`dungeons.json` and `mdt.json` must not be listed.**

Run: `git diff --numstat src/data/generated/`
Expected: `1	0` for each of the eight `<slug>.json` — one added line (`"mdtVersion": "6.3.35",`), nothing removed. Anything else means the extraction is not reproducing Season 2: STOP and report.

Read `src/data/generated/seasons.json`. Expected: one row, `"id": "midnight-2"`, `"expansion": "Midnight"`, `"number": 2`, `"current": true`, and the eight slugs in config order.

- [ ] **Step 9: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/generated-index.test.mjs scripts/season-index.test.mjs`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, whole suite — `seasons.json` is an array, so `src/lib/data.ts`'s glob, which keeps only files with an `enemies` list, leaves it out.

- [ ] **Step 10: Commit**

```bash
git add scripts/config.mjs scripts/extract-mdt.mjs scripts/build-maps.mjs scripts/generated-index.test.mjs src/data/generated/seasons.json src/data/generated/altar-of-fangs.json src/data/generated/den-of-nalorakk.json src/data/generated/kings-rest.json src/data/generated/murder-row.json src/data/generated/ruby-life-pools.json src/data/generated/temple-of-sethraliss.json src/data/generated/the-blinding-vale.json src/data/generated/voidscar-arena.json
git commit -F - <<'EOF'
List seasons in the config, and extract only the current one

Changing season used to mean rewriting SEASON_DUNGEONS, which dropped the
previous season and every card written for it. A season is now an entry
in SEASONS; only the current one is read from MDT, and any other is
rebuilt from its committed files, since the MDT that knew it may not.

Each dungeon file now records the MDT release it came from, so an
archived dungeon can say which release it froze at. Re-extracting Season
2 against the same MDT 6.3.35 adds that line and changes nothing else.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: Maps, cards and reports cover the current season only

**Files:**
- Modify: `scripts/map-cache.mjs` (add `carryDigests`)
- Test: `scripts/map-cache.test.mjs`
- Modify: `scripts/build-maps.mjs` (`main`)
- Modify: `scripts/scaffold-content.mjs` (`main`)
- Modify: `scripts/mdt-report.mjs` (`main`)

**Interfaces:**
- Consumes: `currentRows(index, seasonRows)` from Task 1; `src/data/generated/seasons.json` from Task 2.
- Produces: `carryDigests(previous: Record<string,string>, slugs: string[]): Record<string,string>`.

- [ ] **Step 1: Write the failing test**

In `scripts/map-cache.test.mjs`, change the import to:

```js
import { carryDigests, rebuildReason, sourceDigest } from './map-cache.mjs'
```

and append:

```js
describe('carryDigests', () => {
  it('keeps the recorded digest of every map this run leaves alone', () => {
    expect(carryDigests({ a: 'da', b: 'db', c: 'dc' }, ['a', 'c'])).toEqual({ a: 'da', c: 'dc' })
  })

  it('records nothing for a map that never had a digest', () => {
    expect(carryDigests({}, ['a'])).toEqual({})
  })
})
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/map-cache.test.mjs`
Expected: FAIL — `carryDigests is not a function` (or not exported).

- [ ] **Step 3: Implement `carryDigests`**

Append to `scripts/map-cache.mjs`:

```js
/**
 * The recorded digests of maps this run does not rebuild.
 *
 * `build:maps` rewrites `source-digests.json` whole. An archived dungeon's map is never rebuilt —
 * its tiles may no longer be in MDT at all — so its digest is carried over rather than dropped:
 * dropped, the map would rebuild for nothing the day its dungeon came back into a pool.
 */
export function carryDigests(previous, slugs) {
  const kept = {}
  for (const slug of slugs) {
    if (previous[slug]) kept[slug] = previous[slug]
  }
  return kept
}
```

- [ ] **Step 4: Run it and make sure it passes**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/map-cache.test.mjs`
Expected: PASS.

- [ ] **Step 5: Record the report as it stands, before touching `mdt-report.mjs`**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run mdt:report`
Expected: it writes one file under `docs/mdt-updates/` and names it. Copy that file to the scratchpad (`C:\Users\damien\AppData\Local\Temp\claude\s\993350110662\scratchpad\report-before.md` — use the Read and Write tools), then delete the original with `node -e "require('fs').unlinkSync('<path it printed>')"`. If the command refuses because the file already exists, STOP and report: a committed report would be overwritten.

- [ ] **Step 6: Restrict `build-maps.mjs` to the current season**

Change the import block to add:

```js
import { carryDigests, rebuildReason, sourceDigest } from './map-cache.mjs'
import { currentRows } from './season-index.mjs'
```

(replacing the existing `map-cache.mjs` import). In `main()`, replace from `const indexFile = …` down to `let built = 0` with:

```js
  const indexFile = path.join(GENERATED_DIR, 'dungeons.json')
  const seasonFile = path.join(GENERATED_DIR, 'seasons.json')
  if (!fs.existsSync(indexFile) || !fs.existsSync(seasonFile)) {
    throw new Error(
      'Run `npm run extract` first: src/data/generated/dungeons.json or seasons.json is missing.',
    )
  }
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'))
  // Only the current season's maps are built: an archived dungeon's tiles may no longer be in MDT.
  const dungeons = currentRows(index, JSON.parse(fs.readFileSync(seasonFile, 'utf8')))
  const archived = index.filter((row) => !dungeons.includes(row)).map((row) => row.slug)

  const previous = loadDigests()
  const digests = {}
  let total = 0
  let built = 0
```

and insert, just above the existing comment `// Written whatever happened, so a run that changed nothing still records the digests it`:

```js
  // Carried, not measured: an archived map is never rebuilt.
  Object.assign(digests, carryDigests(previous, archived))

```

- [ ] **Step 7: Restrict `scaffold-content.mjs` to the current season**

Add to its imports:

```js
import { currentRows } from './season-index.mjs'
```

and replace, in `main()`, from `const indexFile = …` down to `const dungeons = JSON.parse(fs.readFileSync(indexFile, 'utf8'))` with:

```js
  const indexFile = path.join(GENERATED_DIR, 'dungeons.json')
  const seasonFile = path.join(GENERATED_DIR, 'seasons.json')
  if (!fs.existsSync(indexFile) || !fs.existsSync(seasonFile)) throw new Error('Run `npm run extract` first.')

  const spells = loadSpells()
  // Only the current season gets new stubs: an archived season's cards are frozen with its data.
  const dungeons = currentRows(
    JSON.parse(fs.readFileSync(indexFile, 'utf8')),
    JSON.parse(fs.readFileSync(seasonFile, 'utf8')),
  )
```

- [ ] **Step 8: Restrict `mdt-report.mjs` to the current season**

Add to its imports:

```js
import { currentRows } from './season-index.mjs'
```

Replace line 93 (`const index = readJson(path.join(GENERATED_DIR, 'dungeons.json'))`) with:

```js
  // An archived season is never re-extracted, so an MDT update cannot have changed it, and its
  // cards are frozen with it: the report covers the current season only.
  const current = currentRows(
    readJson(path.join(GENERATED_DIR, 'dungeons.json')),
    readJson(path.join(GENERATED_DIR, 'seasons.json')),
  )
```

and line 135 (`for (const summary of index) {`) with `for (const summary of current) {`.

- [ ] **Step 9: Run each script and check it does what it did before**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build:maps`
Expected: eight dungeons listed `unchanged`, `0 rebuilt, 8 left alone`. Then `git status --short public/maps/` — expected empty: `source-digests.json` is byte-identical.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run scaffold`
Expected: eight dungeon lines, then `0 files created, … kept (never overwritten).` `git status --short content/` — expected empty.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run mdt:report`
Then compare the new report with `report-before.md` (Read both). Expected: identical. Delete the new report with `node -e "require('fs').unlinkSync('<path>')"`, and `git status --short docs/` — expected empty.

- [ ] **Step 10: Commit**

```bash
git add scripts/map-cache.mjs scripts/map-cache.test.mjs scripts/build-maps.mjs scripts/scaffold-content.mjs scripts/mdt-report.mjs
git commit -F - <<'EOF'
Build maps, stubs and reports for the current season only

An archived dungeon's tiles may be gone from MDT, its cards are frozen
with its data, and no MDT update can have changed it, so the three steps
that would touch it now skip it. build:maps carries its digest forward
rather than dropping it, so a returning dungeon does not rebuild its map
for nothing.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: Seasons in the app

**Files:**
- Modify: `src/lib/types.ts` (`Dungeon`, new `Season`)
- Create: `src/lib/seasons.ts`
- Create: `src/test/seasons.ts`
- Test: `src/lib/seasons.test.ts`

**Interfaces:**
- Consumes: `src/data/generated/seasons.json` (Task 2).
- Produces:
  - `interface Season { id: string; expansion: string; number: number; current: boolean; dungeons: string[] }` in `src/lib/types.ts`; `Dungeon.mdtVersion: string`.
  - From `src/lib/seasons.ts`: `seasonList: Season[]`; `currentSeason(seasons = seasonList): Season`; `archivedSeasons(seasons = seasonList): Season[]`; `isArchived(slug, seasons = seasonList): boolean`; `archivedSeasonOf(slug, seasons = seasonList): Season | undefined`.
  - From `src/test/seasons.ts`: `withCurrentArchived(): Season[]` — `[next, archived]`: an empty current season numbered after the real one, then the real current season with `current: false`.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/seasons.test.ts`:

```ts
// ABOUTME: Tests which season is current and which dungeons are archived, against the real seasons.json.
// ABOUTME: Archive cases run on withCurrentArchived(), since no real archived season exists before Season 3.

import { describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from './data'
import { archivedSeasonOf, archivedSeasons, currentSeason, isArchived, seasonList } from './seasons'
import { withCurrentArchived } from '../test/seasons'

describe('The real season list', () => {
  it('has exactly one current season, and leads with it', () => {
    expect(seasonList.filter((s) => s.current)).toHaveLength(1)
    expect(seasonList[0].current).toBe(true)
  })

  it('lists only dungeons the app carries', () => {
    for (const season of seasonList) {
      for (const slug of season.dungeons) expect(getDungeon(slug), slug).toBeDefined()
    }
  })

  it('accounts for every dungeon in the index', () => {
    const listed = new Set(seasonList.flatMap((s) => s.dungeons))
    for (const d of dungeonList) expect(listed.has(d.slug), d.slug).toBe(true)
  })
})

describe('currentSeason', () => {
  it('is the season marked current', () => {
    expect(currentSeason().current).toBe(true)
  })

  it('refuses a list with no current season', () => {
    expect(() => currentSeason(withCurrentArchived().slice(1))).toThrow(/no current season/)
  })
})

describe('Archived dungeons', () => {
  const seasons = withCurrentArchived()
  const slug = currentSeason().dungeons[0]

  it('reads no dungeon of the real current season as archived', () => {
    for (const s of currentSeason().dungeons) expect(isArchived(s), s).toBe(false)
    expect(archivedSeasonOf(slug)).toBeUndefined()
  })

  it('reads a dungeon no current season lists as archived, under its season', () => {
    expect(isArchived(slug, seasons)).toBe(true)
    expect(archivedSeasonOf(slug, seasons)?.id).toBe(seasons[1].id)
  })

  it('reads a returning dungeon as current again', () => {
    const returning = [{ ...seasons[0], dungeons: [slug] }, seasons[1]]
    expect(isArchived(slug, returning)).toBe(false)
    expect(archivedSeasonOf(slug, returning)).toBeUndefined()
  })

  it('names the most recent archived season a dungeon belonged to', () => {
    const older = { ...seasons[1], id: 'older', number: seasons[1].number - 1 }
    expect(archivedSeasonOf(slug, [seasons[0], seasons[1], older])?.id).toBe(seasons[1].id)
  })

  it('lists the archived seasons in the order given, without the current one', () => {
    expect(archivedSeasons(seasons).map((s) => s.id)).toEqual([seasons[1].id])
  })
})

describe('Provenance', () => {
  it('names the MDT release every dungeon was extracted from', () => {
    for (const d of dungeonList) expect(getDungeon(d.slug)!.mdtVersion, d.slug).toMatch(/^\d+\.\d+/)
  })
})
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/seasons.test.ts`
Expected: FAIL — `./seasons` does not exist.

- [ ] **Step 3: Add the types**

In `src/lib/types.ts`, inside `interface Dungeon`, right after `file: string`:

```ts
  /** The MDT release this dungeon was extracted from. An archived dungeon keeps the one it froze at. */
  mdtVersion: string
```

and after the closing brace of `interface DungeonSummary`:

```ts

/** One row of seasons.json. `dungeons` are slugs, in the order the season lists them. */
export interface Season {
  id: string
  /** The expansion's English name, shown as written — like a dungeon's `englishName`. */
  expansion: string
  number: number
  current: boolean
  dungeons: string[]
}
```

- [ ] **Step 4: Write `src/lib/seasons.ts`**

```ts
// ABOUTME: The seasons the codex carries, read from seasons.json: which is current, which dungeons are archived.
// ABOUTME: Every function takes the season list, defaulting to the real one, so archive behaviour is testable.

/**
 * Seasons.
 *
 * A dungeon is **archived** when the current season does not list it — so a dungeon that comes
 * back in a later season is current again with nothing else to do. `seasons.json` is written by
 * `scripts/extract-mdt.mjs`: current season first, then the archived ones, most recent first.
 *
 * Each function takes the list as a parameter only so that tests can archive the real current
 * season before a real archive exists; the app always passes nothing.
 */

import seasonData from '../data/generated/seasons.json'
import type { Season } from './types'

export const seasonList = seasonData as Season[]

export function currentSeason(seasons: Season[] = seasonList): Season {
  const current = seasons.find((s) => s.current)
  if (!current) throw new Error('The season list has no current season.')
  return current
}

/** Every season but the current one, in the order given — most recent first, from seasons.json. */
export function archivedSeasons(seasons: Season[] = seasonList): Season[] {
  return seasons.filter((s) => !s.current)
}

export function isArchived(slug: string, seasons: Season[] = seasonList): boolean {
  return !currentSeason(seasons).dungeons.includes(slug)
}

/** The most recent archived season listing this dungeon; nothing when the dungeon is current. */
export function archivedSeasonOf(slug: string, seasons: Season[] = seasonList): Season | undefined {
  if (!isArchived(slug, seasons)) return undefined
  return archivedSeasons(seasons).find((s) => s.dungeons.includes(slug))
}
```

- [ ] **Step 5: Write `src/test/seasons.ts`**

```ts
// ABOUTME: A season list with the real current season archived, to test archive behaviour before a real archive exists.
// ABOUTME: Only the season wrapped around the dungeons is built here; dungeons, cards and versions are real.

import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'

/**
 * The real current season, archived behind an empty current season numbered after it.
 *
 * No real archived season exists until Season 3 is extracted. A season is our own format — not
 * an external input like MDT's files or Wowhead's pages, which is what the no-fakes rule guards
 * — so wrapping one around the real dungeons tests the real code on real data. The end-to-end
 * proof on a real archive lands with Season 3 (#64).
 */
export function withCurrentArchived(): Season[] {
  const real = currentSeason()
  return [
    { id: 'next', expansion: real.expansion, number: real.number + 1, current: true, dungeons: [] },
    { ...real, current: false },
  ]
}
```

- [ ] **Step 6: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/seasons.test.ts`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error. (`DungeonMap.test.tsx`'s `doctoredDungeon` spreads a real dungeon, so it carries `mdtVersion` already.)

- [ ] **Step 7: Commit**

```bash
git add src/lib/types.ts src/lib/seasons.ts src/lib/seasons.test.ts src/test/seasons.ts
git commit -F - <<'EOF'
Tell the app which season is current and which dungeons are archived

Every page that will treat an archived dungeon differently asks the same
question, so it is answered once. The season list is a parameter so that
tests can archive the real Season 2 before a real archive exists.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 5: The home page leads with the current season and folds the past away

**Files:**
- Create: `src/components/DungeonGrid.tsx`
- Create: `src/components/ArchivedSeason.tsx`
- Modify: `src/routes/Home.tsx` (whole file)
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Modify: `index.html:7`
- Test: `src/routes/Home.test.tsx`

**Interfaces:**
- Consumes: `seasonList`, `currentSeason`, `archivedSeasons` (Task 4); `withCurrentArchived` (Task 4).
- Produces:
  - `DungeonGrid({ slugs }: { slugs: string[] })` — default export of `src/components/DungeonGrid.tsx`.
  - `ArchivedSeason({ season, children }: { season: Season; children: ReactNode })` — default export of `src/components/ArchivedSeason.tsx`; renders `<details data-season={season.id}>`, closed.
  - `Home({ seasons }: { seasons?: Season[] })`; the current grid sits in `<section data-season={id}>`.
  - i18n keys `home.eyebrow` (now `{expansion} · SEASON {n}`) and `season.archived`.

- [ ] **Step 1: Write the failing tests**

In `src/routes/Home.test.tsx`, add to the imports:

```tsx
import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'
import { withCurrentArchived } from '../test/seasons'
```

Replace the `mount` helper with:

```tsx
const mount = (seasons?: Season[]) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <Home seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )
```

Replace the test `'shows one card per dungeon in the pool'` with:

```tsx
  it('shows one card per dungeon of the current season', () => {
    const { container } = mount()
    const grid = container.querySelector(`section[data-season="${currentSeason().id}"]`) as HTMLElement
    expect(grid.querySelectorAll('a[href^="/d/"]')).toHaveLength(currentSeason().dungeons.length)
  })
```

and append a new block at the end of the file:

```tsx
describe('Archived seasons', () => {
  it('folds nothing away while the codex carries a single season', () => {
    const { container } = mount()
    expect(container.querySelector('details')).toBeNull()
  })

  it('folds an archived season away under its name, closed, with a card per dungeon', () => {
    const seasons = withCurrentArchived()
    const archived = seasons[1]
    const { container } = mount(seasons)
    const fold = container.querySelector(`details[data-season="${archived.id}"]`) as HTMLDetailsElement
    expect(fold).not.toBeNull()
    expect(fold.open).toBe(false)
    expect(within(fold).getByText(`${archived.expansion} · Season ${archived.number} — archived`)).toBeDefined()
    for (const slug of archived.dungeons) {
      expect(fold.querySelector(`a[href="/d/${slug}"]`), slug).not.toBeNull()
    }
  })

  it('heads the page with the current season, not the archived one', () => {
    const [next] = withCurrentArchived()
    mount(withCurrentArchived())
    expect(screen.getByText(`${next.expansion.toUpperCase()} · SEASON ${next.number}`)).toBeDefined()
  })
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/routes/Home.test.tsx`
Expected: FAIL — no `section[data-season]`, no `details`, and the eyebrow still reads `MIDNIGHT · SEASON 2` for the injected list. The existing `'announces which season it covers'` test still passes.

- [ ] **Step 3: Add the strings**

`src/lib/i18n/en.ts`: replace `'home.eyebrow': 'MIDNIGHT · SEASON 2',` with

```ts
  'home.eyebrow': '{expansion} · SEASON {n}',
```

and add right after the `'home.cards'` entry:

```ts
  'season.archived': '{expansion} · Season {n} — archived',
```

`src/lib/i18n/fr.ts`: replace `'home.eyebrow': 'MIDNIGHT · SAISON 2',` with

```ts
  'home.eyebrow': '{expansion} · SAISON {n}',
```

and add right after its `'home.cards'` entry:

```ts
  'season.archived': '{expansion} · Saison {n} — archivée',
```

- [ ] **Step 4: Write `src/components/DungeonGrid.tsx`**

The card is moved verbatim from `Home.tsx`, comment included.

```tsx
// ABOUTME: A grid of dungeon cards — map, counts, timer, summary and codex progress — one per slug given.
// ABOUTME: The home page draws the current season with it, and each archived season inside its fold.

import { Link } from 'react-router-dom'
import { dungeonList, getDungeon, mapUrl } from '../lib/data'
import { contentProgress, getDungeonContent } from '../lib/content'
import { getHighlights } from '../lib/highlights'
import { useI18n } from '../lib/i18n/context'

export default function DungeonGrid({ slugs }: { slugs: string[] }) {
  const { t, plural, locale } = useI18n()

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {slugs.map((slug) => {
        const summary = dungeonList.find((d) => d.slug === slug)
        if (!summary) return null
        const dungeon = getDungeon(summary.slug)
        const content = getDungeonContent(summary.slug, locale)
        const progress = dungeon
          ? contentProgress(summary.slug, [...new Set(dungeon.enemies.map((e) => e.id))], locale)
          : { written: 0, total: 0 }
        // Not `summary.bosses`: that is written by the extraction out of MDT's `isBoss`, which
        // flags every unit appearing in an encounter and cannot see a card demoting one. This
        // is the same list the briefing shows, so the two pages cannot drift apart.
        const bosses = getHighlights(summary.slug, locale).bosses.length

        return (
          <Link
            key={summary.slug}
            to={`/d/${summary.slug}`}
            className="group overflow-hidden rounded-lg border border-ink-700 bg-ink-900 transition hover:border-gold-500"
          >
            <div className="relative h-32 overflow-hidden bg-ink-950">
              <img
                src={mapUrl(summary.slug)}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/40 to-transparent" />
            </div>

            <div className="p-3">
              <h2 className="font-semibold text-ink-100 group-hover:text-gold-400">
                {summary.englishName}
              </h2>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-400">
                <span>{plural('home.bosses', bosses)}</span>
                <span>{plural('common.packs', summary.packCount)}</span>
                <span>{plural('common.forces', summary.totalCount)}</span>
                {content?.timer && (
                  <span className="text-gold-500">{t('common.minutes', { n: content.timer })}</span>
                )}
              </div>
              {content?.summary && <p className="mt-2 text-xs text-ink-400">{content.summary}</p>}

              <div className="mt-3 flex items-center gap-2">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800">
                  <div
                    className="h-full rounded-full bg-gold-500"
                    style={{ width: `${progress.total ? (progress.written / progress.total) * 100 : 0}%` }}
                  />
                </div>
                <span className="text-[10px] text-ink-600 tabular-nums">
                  {t('home.cards', { written: progress.written, total: progress.total })}
                </span>
              </div>
            </div>
          </Link>
        )
      })}
    </div>
  )
}
```

- [ ] **Step 5: Write `src/components/ArchivedSeason.tsx`**

```tsx
// ABOUTME: A past season, folded away under its name; the home page and the tips index both use it.
// ABOUTME: Closed by default, so a page stays about the season players are running.

import type { ReactNode } from 'react'
import { useI18n } from '../lib/i18n/context'
import type { Season } from '../lib/types'

export default function ArchivedSeason({ season, children }: { season: Season; children: ReactNode }) {
  const { t } = useI18n()

  return (
    <details data-season={season.id} className="mt-10">
      <summary className="cursor-pointer text-xs font-semibold tracking-[0.2em] text-ink-400 hover:text-gold-400">
        {t('season.archived', { expansion: season.expansion, n: season.number })}
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  )
}
```

- [ ] **Step 6: Rewrite `src/routes/Home.tsx`**

```tsx
// ABOUTME: The home page: the current season's dungeons with their codex progress, past seasons folded below.
// ABOUTME: Progress counts what the reader sees, fallback to the base language included.

import { Link } from 'react-router-dom'
import { archivedSeasons, currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import ArchivedSeason from '../components/ArchivedSeason'
import DungeonGrid from '../components/DungeonGrid'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SiteFooter from '../components/SiteFooter'
import { useSearch } from '../components/SearchPalette'

/** `seasons` is the real list everywhere but in tests, which archive the current season to see the fold. */
export default function Home({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const { open: openSearch } = useSearch()
  const season = currentSeason(seasons)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-[0.2em] text-gold-500">
            {t('home.eyebrow', { expansion: season.expansion.toLocaleUpperCase(locale), n: season.number })}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('home.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">
            {t('home.intro', { n: season.dungeons.length })}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/tips"
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('nav.tips')}
          </Link>
          <button
            onClick={openSearch}
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('search.open')}
          </button>
          <LocaleSwitcher />
        </div>
      </header>

      <section data-season={season.id}>
        <DungeonGrid slugs={season.dungeons} />
      </section>

      {archivedSeasons(seasons).map((archived) => (
        <ArchivedSeason key={archived.id} season={archived}>
          <DungeonGrid slugs={archived.dungeons} />
        </ArchivedSeason>
      ))}

      <SiteFooter />
    </div>
  )
}
```

- [ ] **Step 7: Give the tab a title no season dates**

`index.html` line 7 becomes:

```html
    <title>Keystone Codex</title>
```

- [ ] **Step 8: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/routes/Home.test.tsx`
Expected: PASS — the new tests, and the unchanged `'MIDNIGHT · SEASON 2'` / `'MIDNIGHT · SAISON 2'` assertions.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 9: Commit**

```bash
git add src/components/DungeonGrid.tsx src/components/ArchivedSeason.tsx src/routes/Home.tsx src/routes/Home.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts index.html
git commit -F - <<'EOF'
Lead the home page with the current season and fold the past away

The eyebrow and the count follow the current season instead of naming
Season 2 in the dictionaries. A past season stays reachable below it,
closed, so the page is about what players are running and does not grow
eight cards a season.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 6: An archived dungeon's pages say so

**Files:**
- Create: `src/components/ArchiveBanner.tsx`
- Modify: `src/components/DungeonHeader.tsx`
- Modify: `src/components/map/DungeonMap.tsx:11,520,755-…,857`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/components/ArchiveBanner.test.tsx` (new), `src/components/map/DungeonMap.test.tsx:13,627`

**Interfaces:**
- Consumes: `archivedSeasonOf`, `seasonList` (Task 4); `getDungeon(slug).mdtVersion` (Task 4); `withCurrentArchived` (Task 4).
- Produces: `ArchiveBanner({ slug, seasons }: { slug: string; seasons?: Season[] })` rendering `<p role="note">`; `DungeonHeader` gains an optional `seasons?: Season[]` prop, passed to the banner; i18n key `season.banner`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/ArchiveBanner.test.tsx`:

```tsx
// ABOUTME: Tests the strip an archived dungeon's pages wear, and that a current dungeon wears none.
// ABOUTME: Archive cases run on withCurrentArchived(): the dungeons and their MDT versions are real.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { getDungeon, getLookup } from '../lib/data'
import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'
import { renderEn, renderFr } from '../test/render'
import { withCurrentArchived } from '../test/seasons'
import ArchiveBanner from './ArchiveBanner'
import DungeonHeader from './DungeonHeader'
import { SearchProvider } from './SearchPalette'

afterEach(cleanup)

const slug = currentSeason().dungeons[0]

const header = (seasons?: Season[]) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <DungeonHeader slug={slug} lookup={getLookup(slug)!} view="overview" seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )

describe('ArchiveBanner', () => {
  it('stays out of the way on a dungeon of the current season', () => {
    renderEn(<ArchiveBanner slug={slug} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names the season and the MDT release an archived dungeon froze at', () => {
    const seasons = withCurrentArchived()
    renderEn(<ArchiveBanner slug={slug} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — archived · MDT data ${getDungeon(slug)!.mdtVersion}`,
    )
  })

  it('says it in French too', () => {
    const seasons = withCurrentArchived()
    renderFr(<ArchiveBanner slug={slug} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — archivée`)
  })
})

describe('DungeonHeader', () => {
  it('wears no banner on a dungeon of the current season', () => {
    header()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('wears the banner on every tab of an archived dungeon', () => {
    header(withCurrentArchived())
    expect(screen.getByRole('note')).toBeDefined()
    expect(screen.getByRole('heading', { name: getDungeon(slug)!.englishName })).toBeDefined()
  })
})
```

In `src/components/map/DungeonMap.test.tsx`, the test `'says whose data the map is drawn from, and which release of it'`: replace `expect(container.textContent).toContain(mdtRelease.version)` with

```tsx
    expect(container.textContent).toContain(lookup.dungeon.mdtVersion)
```

and remove `mdtRelease,` from the `'../../lib/data'` import at the top of the file (line 13) — it has no other use there.

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/ArchiveBanner.test.tsx src/components/map/DungeonMap.test.tsx`
Expected: `ArchiveBanner.test.tsx` FAILS — `./ArchiveBanner` does not exist. `DungeonMap.test.tsx` still PASSES: today every dungeon's `mdtVersion` equals `mdtRelease.version`, so that assertion cannot tell the two apart until a season is archived. Say so in the task report; it is the honest limit of that test, not a reason to weaken it.

- [ ] **Step 3: Add the strings**

`src/lib/i18n/en.ts`, right after `'season.archived'`:

```ts
  'season.banner': '{expansion} · Season {n} — archived · MDT data {version}',
```

and replace the two lines of `'mdtError.notInPool'` with:

```ts
  'mdtError.notInPool':
    'This dungeon (MDT index {mdtIndex}) is not one this codex covers — the route cannot be imported here.',
```

`src/lib/i18n/fr.ts`, right after `'season.archived'`:

```ts
  'season.banner': '{expansion} · Saison {n} — archivée · données MDT {version}',
```

and replace the two lines of `'mdtError.notInPool'` with:

```ts
  'mdtError.notInPool':
    'Ce donjon (index MDT {mdtIndex}) n’est pas couvert par ce codex — route non importable ici.',
```

- [ ] **Step 4: Write `src/components/ArchiveBanner.tsx`**

```tsx
// ABOUTME: The strip across an archived dungeon's pages: the season it belonged to, the MDT release it froze at.
// ABOUTME: Renders nothing for a dungeon of the current season.

import { getDungeon } from '../lib/data'
import { useI18n } from '../lib/i18n/context'
import { archivedSeasonOf, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'

/** `seasons` is the real list everywhere but in tests, which archive the current season to see the strip. */
export default function ArchiveBanner({ slug, seasons = seasonList }: { slug: string; seasons?: Season[] }) {
  const { t } = useI18n()
  const season = archivedSeasonOf(slug, seasons)
  const dungeon = getDungeon(slug)
  if (!season || !dungeon) return null

  return (
    <p
      role="note"
      className="shrink-0 border-b border-gold-500/30 bg-gold-500/10 px-4 py-1.5 text-[11px] text-gold-400"
    >
      {t('season.banner', { expansion: season.expansion, n: season.number, version: dungeon.mdtVersion })}
    </p>
  )
}
```

- [ ] **Step 5: Mount it in `DungeonHeader`, above the bar every tab wears**

In `src/components/DungeonHeader.tsx`, add to the imports:

```tsx
import type { Season } from '../lib/types'
import ArchiveBanner from './ArchiveBanner'
```

Add `seasons` to the destructured props and to their type:

```tsx
export default function DungeonHeader({
  slug,
  lookup,
  view,
  note,
  seasons,
  children,
}: {
  slug: string
  lookup: DungeonLookup
  view: DungeonTab
  note?: string
  /** Only tests pass it, to archive the current season; the banner reads the real list otherwise. */
  seasons?: Season[]
  children?: ReactNode
}) {
```

and wrap the returned `<header>` in a fragment, the banner first:

```tsx
  return (
    <>
      <ArchiveBanner slug={slug} seasons={seasons} />
      <header className="flex shrink-0 items-center gap-4 border-b border-ink-800 px-4 py-2.5">
        {/* …the existing header content, unchanged… */}
      </header>
    </>
  )
```

(Both parents — `DungeonPage` and `HighlightsPage` — lay the header out in a `flex h-full flex-col`; the banner's `shrink-0` keeps it a fixed strip there.)

- [ ] **Step 6: Credit the dungeon's own MDT release on the map**

In `src/components/map/DungeonMap.tsx`:
- line 520: `{showLegend && <Legend hidden={hiddenPips} onToggle={togglePip} version={lookup.dungeon.mdtVersion} />}`
- `function Legend`: add `version` to the destructured props and `version: string` to their type.
- line 857: `{t('credits.mdt', { version })} {t('credits.blizzardShort')}`
- remove `mdtRelease,` from the `'../../lib/data'` import (line 11): it has no other use in the file. Grep `mdtRelease` in `DungeonMap.tsx` afterwards — expected: no match.

- [ ] **Step 7: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/ArchiveBanner.test.tsx src/components/map/DungeonMap.test.tsx src/routes/DungeonPage.test.tsx src/components/SearchPalette.test.tsx`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 8: Commit**

```bash
git add src/components/ArchiveBanner.tsx src/components/ArchiveBanner.test.tsx src/components/DungeonHeader.tsx src/components/map/DungeonMap.tsx src/components/map/DungeonMap.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F - <<'EOF'
Mark an archived dungeon's pages with its season and MDT release

An archived dungeon still works in full, so nothing else tells a reader
its data stopped moving. The map's credit line names the dungeon's own
release for the same reason, and the import error stops naming a season.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 7: Search ranks the current season first and tags the past

**Files:**
- Modify: `src/lib/search.ts`
- Modify: `src/components/SearchPalette.tsx` (the hit's second line becomes `HitWhere`)
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/lib/search.test.ts`, `src/components/SearchPalette.test.tsx`

**Interfaces:**
- Consumes: `currentSeason`, `archivedSeasonOf`, `seasonList` (Task 4); `withCurrentArchived` (Task 4).
- Produces: `search(query, locale = DEFAULT_LOCALE, currentSlug?, seasons: Season[] = seasonList)`; `SearchHit.season?: { expansion: string; number: number }`, set only for an archived dungeon; `export function HitWhere({ hit }: { hit: SearchHit })` from `SearchPalette.tsx`; i18n key `season.short`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/search.test.ts`, add to the imports:

```ts
import { withCurrentArchived } from '../test/seasons'
```

and append:

```ts
describe('Archived seasons', () => {
  it('ranks a current dungeon before an archived one at equal tier', () => {
    const [next, archived] = withCurrentArchived()
    const later = dungeonList[dungeonList.length - 1].slug
    const seasons = [{ ...next, dungeons: [later] }, archived]
    expect(search('a', 'en', undefined, seasons).hits[0].slug).toBe(later)
  })

  it('marks a hit in an archived dungeon with its season', () => {
    const seasons = withCurrentArchived()
    const { enemy } = anyMob()
    const hit = search(String(enemy.id), 'en', undefined, seasons).hits[0]
    expect(hit.season).toEqual({ expansion: seasons[1].expansion, number: seasons[1].number })
  })

  it('leaves a hit in the current season unmarked', () => {
    const { enemy } = anyMob()
    expect(search(String(enemy.id), 'en').hits[0].season).toBeUndefined()
  })
})
```

In `src/components/SearchPalette.test.tsx`, change the `./SearchPalette` import to `import { HitWhere, SearchProvider, useSearch } from './SearchPalette'`, add:

```tsx
import { search } from '../lib/search'
import { currentSeason } from '../lib/seasons'
import { withCurrentArchived } from '../test/seasons'
```

and append:

```tsx
describe('Where a hit lives', () => {
  const slug = currentSeason().dungeons[0]
  const id = String([...getLookup(slug)!.enemyById.values()][0].id)

  it('names the season of a hit in an archived dungeon', () => {
    const seasons = withCurrentArchived()
    const hit = search(id, 'en', undefined, seasons).hits[0]
    renderEn(<HitWhere hit={hit} />)
    expect(screen.getByText(`${seasons[1].expansion} S${seasons[1].number}`)).toBeDefined()
  })

  it('names only the dungeon of a hit in the current season', () => {
    const hit = search(id, 'en').hits[0]
    const { container } = renderEn(<HitWhere hit={hit} />)
    expect(container.textContent).toBe(hit.dungeonName)
  })
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/search.test.ts src/components/SearchPalette.test.tsx`
Expected: FAIL — `hit.season` is undefined, `HitWhere` is not exported, and the ranking test's first hit is not from `later`. **If the ranking test passes before Step 4, STOP and report**: it would mean the property is not observable with this data, and the assertion must not be weakened to fit.

- [ ] **Step 3: Add the string**

`src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`, each right after its `'season.banner'` entry:

```ts
  'season.short': '{expansion} S{n}',
```

- [ ] **Step 4: Make `search` season-aware**

In `src/lib/search.ts`:

Add to the imports:

```ts
import { archivedSeasonOf, currentSeason, seasonList } from './seasons'
import type { Enemy, Season } from './types'
```

(replacing the existing `import type { Enemy } from './types'`).

In `interface SearchHit`, after `viaSpell?: string`:

```ts
  /** Set only for a dungeon of an archived season, so a global list can say a hit is from the past. */
  season?: { expansion: string; number: number }
```

Replace `const toHit = …` with:

```ts
const toHit =
  (seasons: Season[]) =>
  ({ entry, viaSpell }: Scored): SearchHit => {
    const archived = archivedSeasonOf(entry.slug, seasons)
    return {
      slug: entry.slug,
      dungeonName: entry.dungeonName,
      npcId: entry.enemy.id,
      name: entry.label,
      displayId: entry.enemy.displayId,
      threat: entry.threat,
      rank: entry.rank,
      viaSpell,
      ...(archived && { season: { expansion: archived.expansion, number: archived.number } }),
    }
  }
```

Change the signature of `search` to:

```ts
/**
 * `seasons` is the real list everywhere but in tests, which archive the current season to see how
 * an archived hit ranks and reads.
 */
export function search(
  query: string,
  locale: Locale = DEFAULT_LOCALE,
  currentSlug?: string,
  seasons: Season[] = seasonList,
): SearchResults {
```

and replace the sort and the return with:

```ts
  // After the open page's own dungeon, so a reader inside an archived dungeon still meets its mobs
  // first; before the name, so the season players are running outranks the alphabet.
  const current = new Set(currentSeason(seasons).dungeons)
  scored.sort(
    (a, b) =>
      a.tier - b.tier ||
      Number(b.entry.slug === currentSlug) - Number(a.entry.slug === currentSlug) ||
      Number(current.has(b.entry.slug)) - Number(current.has(a.entry.slug)) ||
      a.entry.label.localeCompare(b.entry.label) ||
      a.entry.enemy.id - b.entry.enemy.id,
  )

  return { hits: scored.slice(0, SEARCH_LIMIT).map(toHit(seasons)), total: scored.length }
```

- [ ] **Step 5: Draw the tag in the palette**

In `src/components/SearchPalette.tsx`, replace the hit row's second line —

```tsx
                    <span className="block truncate text-[11px] text-ink-400">
                      {hit.dungeonName}
                      {hit.viaSpell ? ` · ${t('search.viaSpell', { spell: hit.viaSpell })}` : ''}
                    </span>
```

— with `<HitWhere hit={hit} />`, and add at the end of the file (importing `type SearchHit` from `'../lib/search'` if the file does not already):

```tsx
/** Where a hit lives: its season when that season is archived, its dungeon, and the spell that matched. */
export function HitWhere({ hit }: { hit: SearchHit }) {
  const { t } = useI18n()

  return (
    <span className="block truncate text-[11px] text-ink-400">
      {hit.season && (
        <span className="mr-1.5 rounded border border-ink-700 px-1 text-[10px] text-ink-500">
          {t('season.short', { expansion: hit.season.expansion, n: hit.season.number })}
        </span>
      )}
      {hit.dungeonName}
      {hit.viaSpell ? ` · ${t('search.viaSpell', { spell: hit.viaSpell })}` : ''}
    </span>
  )
}
```

If `t` is no longer used in the component that rendered the row, leave its other uses alone — only remove a binding this change made unused.

- [ ] **Step 6: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/search.test.ts src/components/SearchPalette.test.tsx`
Expected: PASS, the existing tests included.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 7: Commit**

```bash
git add src/lib/search.ts src/lib/search.test.ts src/components/SearchPalette.tsx src/components/SearchPalette.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F - <<'EOF'
Rank the current season first in search, and tag archived hits

Search covers every dungeon the codex carries, so once a season is
archived a reader would meet its mobs mixed in with the ones they are
fighting this week. The tag says which season a hit belongs to; the
ranking puts this season's first at equal relevance.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 8: The tips index, season by season

**Files:**
- Modify: `src/lib/tipIndex.ts` (whole file)
- Modify: `src/routes/TipsIndex.tsx` (whole file)
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (`tipsIndex.empty`)
- Test: `src/lib/tipIndex.test.ts`, `src/routes/TipsIndex.test.tsx`

**Interfaces:**
- Consumes: `currentSeason`, `seasonList` (Task 4); `ArchivedSeason` (Task 5); `withCurrentArchived` (Task 4).
- Produces: `getSeasonTips(locale = DEFAULT_LOCALE, season: Season = currentSeason()): DungeonTips[]` (same result as today for the current season); `interface SeasonTips { season: Season; groups: DungeonTips[] }`; `getTipsBySeason(locale = DEFAULT_LOCALE, seasons: Season[] = seasonList): SeasonTips[]`; `TipsIndex({ seasons }: { seasons?: Season[] })`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/tipIndex.test.ts`, change the `./tipIndex` import to `import { getSeasonTips, getTipsBySeason } from './tipIndex'`, add `import { withCurrentArchived } from '../test/seasons'`, and append:

```ts
describe('getTipsBySeason', () => {
  it('leads with the current season, holding what getSeasonTips holds', () => {
    const [first] = getTipsBySeason('en')
    expect(first.season.current).toBe(true)
    expect(first.groups).toEqual(getSeasonTips('en'))
  })

  it('keeps the current season even before anyone has written for it', () => {
    const [current, archived] = getTipsBySeason('en', withCurrentArchived())
    expect(current.season.current).toBe(true)
    expect(current.groups).toEqual([])
    expect(archived.groups).toEqual(getSeasonTips('en'))
  })

  it('leaves out an archived season nobody wrote a tip for', () => {
    const untipped = dungeonList.find((d) => getHighlights(d.slug, 'en').tips.length === 0)!
    const [next, archived] = withCurrentArchived()
    const seasons = [next, { ...archived, dungeons: [untipped.slug] }]
    expect(getTipsBySeason('en', seasons).map((s) => s.season.id)).toEqual([next.id])
  })
})
```

In `src/routes/TipsIndex.test.tsx`, add `import { withCurrentArchived } from '../test/seasons'` and append:

```tsx
describe('TipsIndex across seasons', () => {
  it('folds nothing away while the codex carries a single season', () => {
    const { container } = renderEn(<TipsIndex />, inRouter)
    expect(container.querySelector('details')).toBeNull()
  })

  it('folds an archived season’s tips away, closed, and says the current season has none yet', () => {
    const seasons = withCurrentArchived()
    const { container } = renderEn(<TipsIndex seasons={seasons} />, inRouter)
    expect(screen.getByText('No tips have been written for this season yet.')).toBeDefined()
    const fold = container.querySelector(`details[data-season="${seasons[1].id}"]`) as HTMLDetailsElement
    expect(fold.open).toBe(false)
    for (const group of getSeasonTips('en')) {
      expect(fold.querySelector(`a[href="/d/${group.slug}/codex"]`), group.slug).not.toBeNull()
    }
  })
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/tipIndex.test.ts src/routes/TipsIndex.test.tsx`
Expected: FAIL — `getTipsBySeason` is not exported; `TipsIndex` ignores `seasons`. (`'folds nothing away…'` passes already: it guards the single-season state.)

- [ ] **Step 3: Change the empty-state string**

`src/lib/i18n/en.ts`: `'tipsIndex.empty': 'No tips have been written for this season yet.',`
`src/lib/i18n/fr.ts`: `'tipsIndex.empty': 'Aucune astuce n’a encore été écrite pour cette saison.',`

- [ ] **Step 4: Rewrite `src/lib/tipIndex.ts`**

```ts
// ABOUTME: The tips written for a season, grouped by dungeon — what the /tips page lists, season by season.
// ABOUTME: Pure derivation over getHighlights: a card written tomorrow raises the page for free.

/**
 * Every tip in a season, dungeon by dungeon.
 *
 * Nothing is authored for this view. `getHighlights` already collects the mobs carrying tips and
 * sorts them most-dangerous-first, so the index inherits that order rather than choosing a second
 * one that could disagree with the briefing's.
 *
 * A season's dungeons come from `seasons.json`, which is also what keeps `content/__fixtures__/`
 * out: a fixture belongs to no season.
 */

import { dungeonList } from './data'
import { getHighlights, type HighlightTip } from './highlights'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import { currentSeason, seasonList } from './seasons'
import type { Season } from './types'

export interface DungeonTips {
  slug: string
  /** English, as every other view names a dungeon — MDT has no other. */
  name: string
  tips: HighlightTip[]
}

/**
 * A dungeon nobody has written a tip for is left out rather than shown empty: a column of empty
 * headings reads as a broken page, not an honest one.
 */
export function getSeasonTips(
  locale: Locale = DEFAULT_LOCALE,
  season: Season = currentSeason(),
): DungeonTips[] {
  return season.dungeons
    .map((slug) => ({
      slug,
      name: dungeonList.find((d) => d.slug === slug)?.englishName ?? slug,
      tips: getHighlights(slug, locale).tips,
    }))
    .filter((group) => group.tips.length > 0)
}

export interface SeasonTips {
  season: Season
  groups: DungeonTips[]
}

/**
 * Every season's tips, current season first. The current season is always there, even before
 * anyone has written for it, so the page can say so; an archived season only when it has tips —
 * a fold that opens onto nothing is a broken promise.
 *
 * `seasons` is the real list everywhere but in tests, which archive the current season.
 */
export function getTipsBySeason(
  locale: Locale = DEFAULT_LOCALE,
  seasons: Season[] = seasonList,
): SeasonTips[] {
  return seasons
    .map((season) => ({ season, groups: getSeasonTips(locale, season) }))
    .filter(({ season, groups }) => season.current || groups.length > 0)
}
```

- [ ] **Step 5: Rewrite `src/routes/TipsIndex.tsx`**

```tsx
// ABOUTME: The tips index: every written tip, grouped under its dungeon — the current season first, past ones folded.
// ABOUTME: A dungeon's name opens its map; a tip's chip opens the map on the pull it names.

import { Link } from 'react-router-dom'
import { getTipsBySeason, type DungeonTips } from '../lib/tipIndex'
import { seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import ArchivedSeason from '../components/ArchivedSeason'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SiteFooter from '../components/SiteFooter'
import TipList from '../components/highlights/TipList'

/** `seasons` is the real list everywhere but in tests, which archive the current season to see the fold. */
export default function TipsIndex({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const [current, ...archived] = getTipsBySeason(locale, seasons)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <Link to="/" className="text-sm text-ink-400 hover:text-gold-400">
            ←
          </Link>
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('tipsIndex.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">{t('tipsIndex.intro')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LocaleSwitcher />
        </div>
      </header>

      {current.groups.length === 0 && <p className="text-sm text-ink-400">{t('tipsIndex.empty')}</p>}
      <TipGroups groups={current.groups} />

      {archived.map(({ season, groups }) => (
        <ArchivedSeason key={season.id} season={season}>
          <TipGroups groups={groups} />
        </ArchivedSeason>
      ))}

      <SiteFooter />
    </div>
  )
}

function TipGroups({ groups }: { groups: DungeonTips[] }) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.slug} className="mb-10">
          <h2 className="mb-3">
            <Link
              to={`/d/${group.slug}/codex`}
              className="text-xs font-semibold tracking-[0.2em] text-gold-500 hover:text-gold-400"
            >
              {group.name}
            </Link>
          </h2>
          <TipList slug={group.slug} tips={group.tips} />
        </section>
      ))}
    </>
  )
}
```

- [ ] **Step 6: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/tipIndex.test.ts src/routes/TipsIndex.test.tsx`
Expected: PASS, the existing tests included.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 7: Commit**

```bash
git add src/lib/tipIndex.ts src/lib/tipIndex.test.ts src/routes/TipsIndex.tsx src/routes/TipsIndex.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F - <<'EOF'
Group the tips index by season, past seasons folded

On a new season's first day nobody has written for it yet, and a page
listing only the current season would be empty while Season 2's tips
still exist. The current season leads, says when it has none, and each
past season's tips wait below it, closed.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 9: Documentation

**Files:**
- Modify: `README.md:3-4,10-11,77-78`
- Modify: `CLAUDE.md:223-224`
- Modify: `.claude/skills/mdt-pipeline/SKILL.md:41-43`
- Modify: `.claude/skills/mdt-update/SKILL.md:41`
- Modify: `.claude/skills/testing/SKILL.md:36-37` (the Unit and Integration rows)
- Modify: `relay/src/index.js:159`

**Interfaces:** none — prose only.

- [ ] **Step 1: README**

Lines 3-4 — replace `currently tuned to the\n**Midnight season 2** pool.` so the sentence reads:

```md
Codex and interactive map for World of Warcraft Mythic+ dungeons, led by the current season —
**Midnight season 2** — with each past season kept below it, frozen and folded away. Every dungeon has three fixed tabs, each its own address:
```

(re-wrap the paragraph to the file's width.) Lines 10-11 become:

```md
Nothing in the code is tied to an expansion: changing season only takes appending it to
`SEASONS` in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then re-running
`npm run data`. The season it replaces stays in the app, archived.
```

Lines 77-78 become:

```md
To change season, append the new season to `SEASONS` in `scripts/config.mjs` and point
`CURRENT_SEASON` at it — everything else (MDT index, force totals, mapID) is read from the game
files. Only the current season is read from MDT: an archived season is rebuilt from its committed
`src/data/generated/<slug>.json`, never re-extracted.
```

- [ ] **Step 2: CLAUDE.md invariants**

Replace the `Nothing is hardcoded for one expansion` bullet (lines 223-224) with:

```md
- **Nothing is hardcoded for one expansion.** Changing season means appending it to `SEASONS`
  in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then running `npm run data`.
- **An archived season is never re-extracted.** Only the current season is read from MDT; any
  other is rebuilt from its committed `src/data/generated/<slug>.json`, whose `mdtVersion` names
  the release it froze at. A file an archived season lists going missing is an error, not a gap.
```

- [ ] **Step 3: The `mdt-pipeline` skill**

Replace the `MDT_EXPANSION` and `SEASON_DUNGEONS` bullets (lines 41-43) with:

```md
- `SEASONS` — every season the codex carries, oldest first: an id, the expansion's English name,
  a number, MDT's folder for it, and its `.lua` file names. **Everything else** — dungeon index,
  total forces, `mapID` — is read from those files; nothing else is hardcoded.
- `CURRENT_SEASON` — the season the app leads with, and the only one `npm run data` reads from
  MDT; the `MDT_EXPANSION` environment variable overrides its folder. Any other season is
  archived: `extract` rebuilds it into `dungeons.json` and `seasons.json` from its committed
  `<slug>.json` (the logic lives in `season-index.mjs`, tested), `build:maps`, `scaffold` and
  `mdt:report` skip it, and only `fetch:assets` still covers it, because `spells.json` and
  `npcs.json` are rebuilt whole.
```

- [ ] **Step 4: The `mdt-update` skill**

Line 41: `→ verify: every one of the eight dungeons logs 100% force coverage, and the run prints no` becomes `→ verify: every dungeon of the current season logs 100% force coverage, and the run prints no`.

- [ ] **Step 5: The `testing` skill**

In the table: add `seasons` to the Unit row's `src/lib/` list and `scripts/season-index`, `scripts/generated-index` to its scripts list; in the Integration row, add `ArchiveBanner` and note that the home page and `TipsIndex` are also tested with the current season archived (`withCurrentArchived()` in `src/test/seasons.ts`). Add one paragraph after the `renderEn` / `renderFr` paragraph:

```md
Archive behaviour — the folded past seasons, the banner, the search tag — is tested before a real
archived season exists by passing `withCurrentArchived()` from `src/test/seasons.ts` wherever a
function or page takes a `seasons` parameter. It wraps the real current season, dungeons and all,
in a season list where it is archived. A season is our own format, not an external input, so this
is not the kind of fake the Test Quality rules forbid; the end-to-end proof on a real archive
lands with Season 3 (#64).
```

- [ ] **Step 6: The relay comment**

`relay/src/index.js` line 159: replace `— 42 characters at the season's longest slug, so` with `— a few dozen characters even at the longest dungeon slug, so`. Read the sentence after the edit to check it still reads.

- [ ] **Step 7: Commit**

```bash
git add README.md CLAUDE.md .claude/skills/mdt-pipeline/SKILL.md .claude/skills/mdt-update/SKILL.md .claude/skills/testing/SKILL.md relay/src/index.js
git commit -F - <<'EOF'
Document seasons in the README, the invariants and the skills

Every place that said changing season means editing SEASON_DUNGEONS was
about to be wrong, and the rule that an archived season is never
re-extracted only holds if it is written down where the next MDT update
will be run from.

Refs #63

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 10: Verify the whole change

**Files:** none changed, unless a check fails.

- [ ] **Step 1: The full suite, typecheck and build**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine — no stray warning or error line. (The workerd WebSocket line some runs print is a known, undocumented relay-suite line; report it if seen, do not chase it.)

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build`
Expected: success.

- [ ] **Step 2: End-to-end**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > /c/Users/damien/AppData/Local/Temp/claude/s/993350110662/scratchpad/e2e.txt 2>&1`
Then read `C:\Users\damien\AppData\Local\Temp\claude\s\993350110662\scratchpad\e2e.txt` (redirect to a file, not a pipe: the testing skill notes a pipe can lose the relay's intermittent line). Expected: every scenario passes, the smoke test's `/Keystone Codex/` title included.

- [ ] **Step 3: Look at it in both languages**

Start the dev server: `export PATH="/c/Program Files/nodejs:$PATH"; npm run dev -- --port 5199 --strictPort > /dev/null 2>&1 &` then open `http://localhost:5199/` in the browser pane (`preview_start` with that `url`). Check, in EN then FR:
- the eyebrow reads `MIDNIGHT · SEASON 2` / `MIDNIGHT · SAISON 2`, the intro counts 8 dungeons, eight cards, **no** fold;
- the tab title is `Keystone Codex`;
- a dungeon page (`#/d/altar-of-fangs`, all three tabs) shows **no** banner, and the map legend's credit names 6.3.35;
- `#/tips` shows the Blinding Vale group and no fold;
- the search palette lists hits with no season tag.

Stop the server by port afterwards: `powershell -NoProfile -Command 'Stop-Process -Id (Get-NetTCPConnection -LocalPort 5199 -State Listen -ErrorAction SilentlyContinue).OwningProcess -Force'`.

- [ ] **Step 4: A clean tree**

Run: `git status --short`
Expected: empty — every change committed, no stray report or generated file.

## Handoff, not tasks

These are outward-facing and stay with the session that owns the conversation, each on RwlRwl's go-ahead:

- Push `multi-season-design` and open the PR, its body carrying `Closes #63`.
- Add the end-to-end scenario "unfold the archive, open an archived dungeon, see the banner" to #64's checklist, and the note that Season 3 is prepared on MDT's `ptr-12.2` branch but neither merged nor deployed before a tagged MDT release.
