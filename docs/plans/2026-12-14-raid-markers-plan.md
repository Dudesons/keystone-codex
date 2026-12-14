# Raid target markers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a route shows the raid target markers MDT stores on enemy clones, and anyone editing it
can set and clear them with a marker tool, live for every peer, in a string MDT reads back.

**Architecture:** a codec module, `src/lib/mdt/markers.ts`, reads `value.enemyAssignments` into
`Route.markers` and writes it back by patching the imported table. The Y.js document gains a
`markers` key under the route's map, adopted from `source` on the first marker edit as `objects`
already is, through one helper both keys share. The page gets a sixth tool whose palette picks a
marker, and `Blip` draws the marker as an SVG glyph.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind 4, Y.js, Vitest 4 (jsdom for components),
Playwright for the end-to-end suite.

**Spec:** `docs/plans/2026-12-14-raid-markers-design.md`. Read it before any task: the decisions it
numbers are cited below by number.

## Global Constraints

- Every new code file starts with two `// ABOUTME: ` lines saying what the file does.
- Code, comments, commit messages and developer-facing strings are in English. French appears only
  in `src/lib/i18n/fr.ts`.
- Commit subjects are in the imperative mood, with no `feat:` / `fix:` prefix. The body says why,
  not what. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Stage files by name, never with `git add -u` or `git add -A`. Never use `--no-verify`.
- Write each commit message to a file outside the repository (the session's scratchpad) and commit
  with `git commit -F <that file>`: `<message file>` in the steps below stands for it.
- The values in angle brackets in Tasks 1, 2, 5 and 9 (`<slug>`, `<pulls>`, the fixture's markers)
  are facts of the real export, which does not exist yet. Task 1 prints them and records them in
  `src/lib/mdt/__fixtures__/README.md`; later tasks copy them from there and never guess them.
- Tests use real data and real code paths. No mocks. A component mounts through `renderEn` /
  `renderFr` (`src/test/render.tsx`), and a page through `openEn`.
- Test output must be pristine. Run Vitest with `--reporter=verbose` to see the console output of
  passing tests, which the default reporter hides.
- A marker is an integer from 1 to 8: star, circle, diamond, triangle, moon, square, cross, skull.
- The marker colours are MDT's `iconColors` (`Modules/DungeonEnemies.lua:357-366`), each 0–1 float
  times 255 and rounded: `#ffeb00`, `#fa9100`, `#d438e6`, `#0af200`, `#b3d1df`, `#00b5ff`,
  `#ff3d2b`, `#fafafa`.
- On a blip, the glyph is centred and spans 60 % of the blip's diameter (`size = r * 1.2`).
- The default marker is the skull, 8.
- Commands run from the worktree root. `npm test` runs every Vitest project; a single file runs
  with `npx vitest run <path>`.

## Files

| File | Responsibility | Tasks |
| --- | --- | --- |
| `src/lib/mdt/__fixtures__/real-export-markers.txt` (new) | a real MDT export carrying markers | 1 |
| `src/lib/mdt/__fixtures__/README.md` | what each fixture holds | 1 |
| `src/lib/mdt/markers.ts` (new) | `RaidMarker`, `Markers`, `RAID_MARKERS`, `luaToMarkers`, `markersToLua` | 2 |
| `src/lib/mdt/markers.test.ts` (new) | unit tests of the above | 2 |
| `src/lib/mdt/route.ts` | `Route.markers`, read and written | 3 |
| `src/lib/mdt/codec.test.ts` | the fixture's compatibility, and markers through `routeToLua` | 1, 3 |
| `src/lib/mdt/route.test.ts` | route literals gain `markers` | 3 |
| `src/lib/mdt/useRouteDoc.ts` | `withAdopted`, the `markers` key, `setMarker`, `clearMarkers`, `MARKER_EDIT` | 3, 4, 5 |
| `src/lib/mdt/useRouteDoc.test.tsx` | the document's markers and their undo | 5 |
| `src/components/map/MarkerGlyph.tsx` (new) | the eight SVG glyphs | 6 |
| `src/components/map/DungeonMap.tsx` | the `markers` prop, the glyph in `Blip` | 6 |
| `src/components/map/DungeonMap.test.tsx` | markers on blips | 6 |
| `src/components/route/MarkerPalette.tsx` (new) | the palette, `DEFAULT_MARKER` | 7 |
| `src/components/route/MarkerPalette.test.tsx` (new) | its tests | 7 |
| `src/components/route/ObjectToolbar.tsx`, `.test.tsx` | the `marker` tool | 7 |
| `src/lib/i18n/en.ts`, `fr.ts` | the keys of design decision 7 | 7 |
| `src/routes/DungeonPage.tsx` | the chosen marker and the toolbar's props (7); the tap and the map's prop (8) | 7, 8 |
| `src/routes/DungeonPage.test.tsx` | setting markers on the page | 8 |
| `e2e/markers.spec.ts` (new) | two browsers, a real export | 9 |
| `README.md`, `.claude/skills/testing/SKILL.md`, `.claude/skills/mdt-pipeline/SKILL.md` | docs | 1, 3, 8, 9 |

---

### Task 1: The real export carrying markers

Needs Damien: he makes the export in game and pastes the string. Nothing in later tasks invents
what it holds: they read the facts this task records.

**Files:**
- Create: `src/lib/mdt/__fixtures__/real-export-markers.txt`
- Modify: `src/lib/mdt/__fixtures__/README.md`
- Modify: `src/lib/mdt/codec.test.ts` (a new `describe` after `In-game compatibility`)
- Modify: `.claude/skills/testing/SKILL.md` (the fixture table under *Testing what needs a WoW install or the network*)

**Interfaces:**
- Produces: the fixture file, and in `__fixtures__/README.md` a section listing its dungeon's slug,
  its `currentDungeonIdx`, its pull count, and its markers as `enemyIdx:cloneIdx → marker`. Tasks 2,
  5 and 9 copy those facts into their tests.

- [ ] **Step 1: Save the string**

Write the string Damien pasted, exactly as pasted, to `src/lib/mdt/__fixtures__/real-export-markers.txt`.

- [ ] **Step 2: Anonymise it**

Run: `node scripts/patch-fixture-name.mjs "marked route" src/lib/mdt/__fixtures__/real-export-markers.txt`
Expected: the script reports the name it replaced. Only the route's `text` and, if present,
`createdBy.name` and `createdBy.realm` change.

- [ ] **Step 3: Print its facts**

Save this throwaway script **outside the repository** (the session scratchpad) as `fixture-facts.mjs`:

```js
// ABOUTME: Prints an MDT export's dungeon index, pull count and enemyAssignments, for pinning fixture facts.
// ABOUTME: Scratch tool, never committed: run with the worktree root as the first argument.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [root, file] = process.argv.slice(2)
const pako = await import(pathToFileURL(path.join(root, 'node_modules/pako/dist/pako.esm.mjs')).href)
const { decodeCbor, luaToJs, isLuaArray } = await import(pathToFileURL(path.join(root, 'src/lib/mdt/cbor.ts')).href)

const raw = fs.readFileSync(file, 'utf8').trim()
if (!raw.startsWith('!~MDT2~')) throw new Error('not an MDT2 string')
const bytes = Uint8Array.from(atob(raw.slice('!~MDT2~'.length)), (c) => c.charCodeAt(0))
const table = decodeCbor(pako.inflateRaw(bytes))
const value = table.get('value')
console.log('text', table.get('text'))
console.log('currentDungeonIdx', value.get('currentDungeonIdx'))
console.log('pulls', value.get('pulls')?.size)
const assignments = value.get('enemyAssignments')
if (!(assignments instanceof Map)) {
  console.log('enemyAssignments', assignments)
} else {
  console.log('enemyAssignments is', isLuaArray(assignments) ? 'an array' : 'a map', 'of', assignments.size)
  for (const [enemy, clones] of assignments) {
    const shape = clones instanceof Map ? (isLuaArray(clones) ? 'array' : 'map') : typeof clones
    console.log(' enemy', enemy, shape, JSON.stringify(luaToJs(clones)), clones instanceof Map ? [...clones.keys()].join(',') : '')
  }
}
```

Run: `node --experimental-transform-types --no-warnings <scratchpad>/fixture-facts.mjs "$(pwd)" src/lib/mdt/__fixtures__/real-export-markers.txt`
Expected: `text marked route`, a `currentDungeonIdx`, a pull count, then one line per enemy.
Find the dungeon's slug: the row of `src/data/generated/dungeons.json` whose `mdtIndex` is that
`currentDungeonIdx`.

Check what the design's *A real export is required* section asks for: seven of the eight markers
(the skull was removed to make the empty table), markers on two clones of one enemy, and an enemy
whose table is empty. Check too that the slug exists:
`luaToRoute` throws on a dungeon outside the pool, and Task 5 calls it at module scope. If anything
is missing, stop and ask Damien for another export. Do not continue on a fixture that cannot prove
those cases.

- [ ] **Step 4: Write the failing compatibility test**

In `src/lib/mdt/codec.test.ts`, after the `In-game compatibility` `describe`, add one for this
fixture. `<slug>`, `<pulls>` and `<enemy with {}>` are the values Step 3 printed:

```ts
/**
 * The same proof for an export carrying raid target markers, MDT's `enemyAssignments`: a table
 * keyed by sparse enemy indices, each holding a sparse table of clone indices. It also carries the
 * empty table MDT's *None* leaves behind (`Modules/DungeonEnemies.lua:376-377`).
 */
describe('In-game compatibility, with raid markers', () => {
  const fixture = path.join(__dirname, '__fixtures__', 'real-export-markers.txt')
  const raw = fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
  const run = raw ? it : it.skip

  run('decodes a string exported from MDT', () => {
    const decoded = decodeMdtString(raw)
    expect(decoded.format).toBe('mdt2')
    expect(decoded.deflate).toBe('raw')
    // The fixture's own facts, recorded in `__fixtures__/README.md`.
    const route = luaToRoute(decoded.table)
    expect(route.name).toBe('marked route')
    expect(route.slug).toBe('<slug>')
    expect(route.pulls).toHaveLength(<pulls>)
    const assignments = asTable(asTable(decoded.table.get('value'))!.get('enemyAssignments'))!
    expect(assignments.get(<enemy with {}>)).toEqual(new Map())
  })

  run("re-encodes CBOR byte for byte identical to the game's", () => {
    const original = pako.inflateRaw(
      Uint8Array.from(atob(raw.slice('!~MDT2~'.length)), (c) => c.charCodeAt(0)),
    )
    expect(toHex(encodeCbor(decodeMdtString(raw).table))).toBe(toHex(original))
  })
})
```

- [ ] **Step 5: Run it**

Run: `npx vitest run src/lib/mdt/codec.test.ts`
Expected: both tests PASS. They pin the existing codec on new input, so there is no red phase
here. Delete the fixture file temporarily and they report as skipped, which shows the guard works.
**If the byte-for-byte test fails, stop:** the codec has met a shape it does not reproduce, and that
is a bug to report, not a test to adjust.

- [ ] **Step 6: Record the facts**

In `src/lib/mdt/__fixtures__/README.md`:
- The opening sentence, "`real-export.txt` and `real-export-strokes.txt` each hold a string
  exported from MDT in game.", becomes "`real-export.txt`, `real-export-strokes.txt` and
  `real-export-markers.txt` each hold a string exported from MDT in game."
- Add a section after the paragraph about `real-export-strokes.txt`:

```markdown
`real-export-markers.txt` exists because neither of the others carries a raid target marker: MDT
creates `value.enemyAssignments` only when its marker menu is first opened, so `real-export.txt`
holds it empty and `real-export-strokes.txt` not at all. It is the fixture behind `markers.test.ts`.

- Dungeon: `<slug>` (`currentDungeonIdx` <n>), <pulls> pulls.
- Markers, as `enemyIdx:cloneIdx → marker`: <one line per marker, from Step 3>.
- Enemy <e> holds an empty table, which is what MDT's *None* leaves behind.
```

- The heading `## Both fixtures have been anonymized` becomes `## Every fixture has been anonymized`.

In `.claude/skills/testing/SKILL.md`, add a row under `real-export.txt` in the fixture table:

```markdown
| `src/lib/mdt/__fixtures__/real-export-markers.txt` | `markers.ts`, the codec | MDT's `enemyAssignments` shapes, the empty table *None* leaves behind, and the only proof the game reads our markers back |
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/mdt/__fixtures__/real-export-markers.txt src/lib/mdt/__fixtures__/README.md src/lib/mdt/codec.test.ts .claude/skills/testing/SKILL.md
git commit -F <message file>
```

Subject: `Add a real MDT export carrying raid target markers`. Body: neither fixture carried a
marker, because MDT creates the table late; this one proves the codec on its shapes before anything
edits them.

---

### Task 2: Read and write markers

**Files:**
- Create: `src/lib/mdt/markers.ts`
- Test: `src/lib/mdt/markers.test.ts`

**Interfaces:**
- Consumes: `cloneKey`, `parseCloneKey` from `src/lib/data.ts`; `LuaTable`, `LuaValue` from
  `src/lib/mdt/cbor.ts`; the fixture facts Task 1 recorded.
- Produces:
  - `type RaidMarker = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8`
  - `type MarkerName = 'star' | 'circle' | 'diamond' | 'triangle' | 'moon' | 'square' | 'cross' | 'skull'`
  - `type Markers = Readonly<Record<string, RaidMarker>>`, keyed by `cloneKey`
  - `const RAID_MARKERS: readonly { marker: RaidMarker; name: MarkerName; color: string }[]`
  - `function luaToMarkers(preset: LuaTable): Markers`
  - `function markersToLua(source: LuaTable | undefined, markers: Markers): LuaValue`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/mdt/markers.test.ts`. `FIXTURE_MARKERS` is the *Markers* list Task 1 wrote into
`__fixtures__/README.md`, as an object literal, for example `{ '12:3': 8, '12:4': 7 }`:

```ts
// ABOUTME: Tests reading and writing the raid target markers a preset sets on enemy clones.
// ABOUTME: A marker nobody touched must leave in the very table it arrived in.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { encodeCbor, isLuaArray, type LuaTable, type LuaValue } from './cbor'
import { decodeMdtString } from './string'
import { RAID_MARKERS, luaToMarkers, markersToLua } from './markers'

/** A Lua table literal, as `codec.test.ts` writes them. */
const lua = (...entries: [number | string, LuaValue][]): LuaTable => new Map(entries)
/** A Lua sequence 1..n. */
const seq = (...values: LuaValue[]): LuaTable => new Map(values.map((v, i) => [i + 1, v]))
const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)
const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

/** A preset whose `value` carries `assignments` as `enemyAssignments`, or carries no such key. */
const preset = (assignments?: LuaValue): LuaTable =>
  lua([
    'value',
    assignments === undefined
      ? lua(['currentDungeonIdx', 164])
      : lua(['currentDungeonIdx', 164], ['enemyAssignments', assignments]),
  ])

const fixture = path.join(__dirname, '__fixtures__', 'real-export-markers.txt')
const marked = fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
const runMarked = marked ? it : it.skip

/** What `__fixtures__/README.md` records the real export to carry. */
const FIXTURE_MARKERS = {
  // copied from the README by hand, one entry per marker
}

describe('The eight markers', () => {
  it('are MDT’s, in MDT’s order', () => {
    expect(RAID_MARKERS.map((m) => m.marker)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(RAID_MARKERS.map((m) => m.name)).toEqual([
      'star', 'circle', 'diamond', 'triangle', 'moon', 'square', 'cross', 'skull',
    ])
  })
})

describe('luaToMarkers', () => {
  it('reads each clone’s marker by clone key', () => {
    const assignments = lua([3, lua([2, 8], [5, 1])], [7, seq(4)])
    expect(luaToMarkers(preset(assignments))).toEqual({ '3:2': 8, '3:5': 1, '7:1': 4 })
  })

  it('reads nothing where there is nothing to read', () => {
    expect(luaToMarkers(preset())).toEqual({})
    expect(luaToMarkers(preset(new Map()))).toEqual({})
    expect(luaToMarkers(preset('not a table'))).toEqual({})
    expect(luaToMarkers(lua(['text', 'no value']))).toEqual({})
  })

  it('skips whatever is not one of the eight markers on an enemy clone', () => {
    const odd = lua(
      // Only clone 5 carries a marker: 9 and 0 are out of range, 2.5 is no index, 'skull' no number.
      [3, lua([1, 9], [2, 0], [3, 2.5], [4, 'skull'], [5, 6])],
      // What MDT's *None* leaves behind.
      [4, new Map()],
      [5, 'not a table'],
      // A key that is not an enemy index.
      ['note', lua([1, 8])],
    )
    expect(luaToMarkers(preset(odd))).toEqual({ '3:5': 6 })
  })

  runMarked('reads the markers of a real export', () => {
    expect(luaToMarkers(decodeMdtString(marked).table)).toEqual(FIXTURE_MARKERS)
  })
})

describe('markersToLua', () => {
  it('hands back the source’s own table when no marker changed', () => {
    const assignments = lua([3, lua([2, 8])], [4, new Map()], ['note', 'kept'])
    const source = preset(assignments)
    expect(markersToLua(source, luaToMarkers(source))).toBe(assignments)
  })

  it('hands back a value that is not a table, when no marker changed', () => {
    expect(markersToLua(preset('not a table'), {})).toBe('not a table')
  })

  it('writes an empty table when there is neither a table nor a marker', () => {
    expect(markersToLua(undefined, {})).toEqual(new Map())
    expect(markersToLua(preset(), {})).toEqual(new Map())
  })

  it('builds the table of a route created here, keys in order', () => {
    const out = markersToLua(undefined, { '9:4': 6, '3:2': 8, '3:1': 1 })
    expect(toHex(encodeCbor(out))).toBe(toHex(encodeCbor(lua([3, seq(1, 8)], [9, lua([4, 6])]))))
  })

  it('sets a marker on a clone that had none, and leaves the source alone', () => {
    const assignments = lua([3, lua([2, 8])])
    const out = asTable(markersToLua(preset(assignments), { '3:2': 8, '5:1': 2 }))!
    // An enemy nobody changed goes out as the very table that came in.
    expect(out.get(3)).toBe(assignments.get(3))
    expect(out.get(5)).toEqual(seq(2))
    expect(assignments.has(5)).toBe(false)
  })

  it('changes a marker', () => {
    const assignments = lua([3, lua([2, 8])])
    const out = asTable(markersToLua(preset(assignments), { '3:2': 1 }))!
    expect(out.get(3)).toEqual(lua([2, 1]))
    expect(asTable(assignments.get(3))!.get(2)).toBe(8)
  })

  it('removes a marker, and drops an enemy it leaves with none', () => {
    const out = asTable(markersToLua(preset(lua([3, lua([2, 8])], [4, seq(5)])), { '4:1': 5 }))!
    expect(out.has(3)).toBe(false)
    expect(out.get(4)).toEqual(seq(5))
  })

  it('keeps an empty table it did not make', () => {
    const empty: LuaTable = new Map()
    const out = asTable(markersToLua(preset(lua([3, lua([2, 8])], [4, empty])), {}))!
    expect(out.get(4)).toBe(empty)
    expect(out.has(3)).toBe(false)
  })

  it('keeps the entries it never read', () => {
    const out = asTable(markersToLua(preset(lua([3, lua([1, 9], [2, 8])], ['note', 'kept'])), {}))!
    expect(out.get('note')).toBe('kept')
    // 9 is no marker we show, so removing ours leaves it where it was.
    expect(out.get(3)).toEqual(lua([1, 9]))
  })

  it('writes a clone table whose keys run 1..n as an array, as MDT writes a Lua sequence', () => {
    // Adding clone 1 beside clone 2 must not leave the keys in the order 2, 1: that order goes out
    // as a CBOR map, where MDT writes the same Lua table as an array.
    const out = asTable(markersToLua(preset(lua([3, lua([2, 8])])), { '3:2': 8, '3:1': 4 }))!
    expect(isLuaArray(asTable(out.get(3))!)).toBe(true)
    expect(toHex(encodeCbor(out.get(3)!))).toBe(toHex(encodeCbor(seq(4, 8))))
  })

  it('replaces an enemyAssignments that is not a table once a marker is set', () => {
    expect(markersToLua(preset('not a table'), { '3:1': 8 })).toEqual(lua([3, seq(8)]))
  })

  runMarked('hands back a real export’s table untouched', () => {
    const table = decodeMdtString(marked).table
    const assignments = asTable(table.get('value'))!.get('enemyAssignments')
    expect(markersToLua(table, luaToMarkers(table))).toBe(assignments)
  })

  runMarked('builds tables of the shape MDT writes, enemy by enemy', () => {
    // The shape, not the bytes: a CBOR map's key order is Lua's hash order, and MDT reads a map in
    // any order. Whether a table goes out as an array or a map is what MDT itself decides. If this
    // fails, do not adjust it: MDT wrote a clone table against the codec's array rule, and that is
    // a finding to report.
    const table = decodeMdtString(marked).table
    const theirs = asTable(asTable(table.get('value'))!.get('enemyAssignments'))!
    const ours = asTable(markersToLua(undefined, luaToMarkers(table)))!
    for (const [enemy, clones] of ours) {
      expect(isLuaArray(asTable(clones)!), `enemy ${enemy}`).toBe(isLuaArray(asTable(theirs.get(enemy))!))
    }
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/mdt/markers.test.ts`
Expected: FAIL, the module `./markers` does not exist.

- [ ] **Step 3: Write the module**

Create `src/lib/mdt/markers.ts`:

```ts
// ABOUTME: Reads the raid target markers an MDT preset sets on enemy clones, and writes them back.
// ABOUTME: Patches the preset's own table, so a marker nobody touched leaves exactly as it came in.

/**
 * MDT stores a marker per enemy clone, never per pull:
 *
 *     preset.value.enemyAssignments[enemyIdx][cloneIdx] = 1..8
 *
 * `Modules/DungeonEnemies.lua:368-403` sets it and `:819-834` draws it. It is a planning note: MDT
 * never marks a unit in game. The table appears only once MDT's marker menu has been opened, and
 * *None* leaves an emptied clone table behind rather than removing it.
 *
 * A marker's identity is its clone, so unlike a drawn object it needs no provenance: comparing
 * what the app holds with what the preset said is enough to know what changed. See
 * `docs/plans/2026-12-14-raid-markers-design.md`, decisions 1 and 2.
 */

import { cloneKey, parseCloneKey } from '../data'
import type { LuaTable, LuaValue } from './cbor'

export type RaidMarker = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export type MarkerName = 'star' | 'circle' | 'diamond' | 'triangle' | 'moon' | 'square' | 'cross' | 'skull'

/** Every clone that carries a marker, by `cloneKey`. A clone with none has no entry. */
export type Markers = Readonly<Record<string, RaidMarker>>

/**
 * The eight markers, in MDT's order. `name` is MDT's own (`MARKER_NAMES`,
 * `Modules/PresetTextIcons.lua:29`). `color` is the one MDT's menu writes each marker's name in
 * (`iconColors`, `Modules/DungeonEnemies.lua:357-366`), each float times 255 and rounded.
 */
export const RAID_MARKERS: readonly { marker: RaidMarker; name: MarkerName; color: string }[] = [
  { marker: 1, name: 'star', color: '#ffeb00' },
  { marker: 2, name: 'circle', color: '#fa9100' },
  { marker: 3, name: 'diamond', color: '#d438e6' },
  { marker: 4, name: 'triangle', color: '#0af200' },
  { marker: 5, name: 'moon', color: '#b3d1df' },
  { marker: 6, name: 'square', color: '#00b5ff' },
  { marker: 7, name: 'cross', color: '#ff3d2b' },
  { marker: 8, name: 'skull', color: '#fafafa' },
]

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

const isIndex = (k: number | string): k is number => typeof k === 'number' && Number.isInteger(k)

/**
 * One of the eight. MDT's own code reserves later values for other icons (`:829`) and draws none
 * of them, so neither do we: such a value stays in the preset, unread.
 */
const isMarker = (v: LuaValue | undefined): v is RaidMarker =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 8

/** Whatever the preset holds as `value.enemyAssignments`, table or not. */
const assignmentsOf = (preset: LuaTable | undefined): LuaValue | undefined =>
  asTable(preset?.get('value'))?.get('enemyAssignments')

export function luaToMarkers(preset: LuaTable): Markers {
  const markers: Record<string, RaidMarker> = {}
  const table = asTable(assignmentsOf(preset))
  if (!table) return markers
  for (const [enemyIdx, clones] of table) {
    const byClone = asTable(clones)
    if (!isIndex(enemyIdx) || !byClone) continue
    for (const [cloneIdx, marker] of byClone) {
      if (isIndex(cloneIdx) && isMarker(marker)) markers[cloneKey(enemyIdx, cloneIdx)] = marker
    }
  }
  return markers
}

/**
 * A copy of `table` with its integer keys first, ascending, then its other keys as they were.
 *
 * The CBOR layer writes a table whose keys run 1..n *in that order* as an array, which is how MDT
 * writes a Lua sequence. A table this module changed must not keep its keys in the order the
 * edits happened to add them, or a sequence would go out as a map.
 */
function sorted(table: LuaTable): LuaTable {
  const keys = [...table.keys()]
  const ints = keys.filter((k): k is number => typeof k === 'number').sort((a, b) => a - b)
  const others = keys.filter((k) => typeof k !== 'number')
  return new Map([...ints, ...others].map((k) => [k, table.get(k)!]))
}

/**
 * The `enemyAssignments` to export: the source's own value, patched where `markers` differs from
 * what `luaToMarkers` read out of it.
 *
 * - No difference hands the source's value back itself, whatever it is: an imported route whose
 *   markers nobody touched re-exports them byte for byte. With no source value either, the empty
 *   table `routeToLua` has always written.
 * - A difference is applied to copies, never to the source, which `Route.source` shares with
 *   every reader of it. An enemy left with no clone is dropped. An emptied table already in the
 *   source stays: we did not make it.
 * - What `luaToMarkers` never read — a value outside 1–8, a key that is no index — is never
 *   touched, because the patch only visits clones whose marker changed.
 */
export function markersToLua(source: LuaTable | undefined, markers: Markers): LuaValue {
  const original = assignmentsOf(source)
  const before = source ? luaToMarkers(source) : {}
  const changed = [...new Set([...Object.keys(before), ...Object.keys(markers)])].filter(
    (key) => before[key] !== markers[key],
  )
  if (changed.length === 0) return original ?? new Map()

  const out: LuaTable = new Map(asTable(original) ?? [])
  for (const key of changed) {
    const { enemyIdx, cloneIdx } = parseCloneKey(key)
    const clones: LuaTable = new Map(asTable(out.get(enemyIdx)) ?? [])
    const marker = markers[key]
    if (marker) clones.set(cloneIdx, marker)
    else clones.delete(cloneIdx)
    if (clones.size > 0) out.set(enemyIdx, sorted(clones))
    else out.delete(enemyIdx)
  }
  return sorted(out)
}
```

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run src/lib/mdt/markers.test.ts --reporter=verbose`
Expected: PASS, none skipped, no console output.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: no error.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mdt/markers.ts src/lib/mdt/markers.test.ts
git commit -F <message file>
```

Subject: `Read and write the raid markers an MDT preset carries`. Body: why the export patches the
source table rather than rebuilding it (decision 2), and why a changed table is re-sorted (MDT
writes a Lua sequence as an array).

---

### Task 3: The route carries markers

**Files:**
- Modify: `src/lib/mdt/route.ts` (`Route`, `luaToRoute`, `routeToLua:165`, `emptyRoute`)
- Modify: `src/lib/mdt/useRouteDoc.ts` (`readRoute`, the hook's initial `route` state)
- Modify: `src/lib/mdt/route.test.ts` (four `Route` literals gain `markers: {}`)
- Test: `src/lib/mdt/codec.test.ts` (the `MDT route` `describe`), `src/lib/mdt/route.test.ts`
- Modify: `.claude/skills/mdt-pipeline/SKILL.md`

**Interfaces:**
- Consumes: `Markers`, `luaToMarkers`, `markersToLua` from Task 2.
- Produces: `Route.markers: Markers`, required. `emptyRoute(...)` returns `markers: {}`.
  `useRouteDoc`'s `route.markers` is derived from `source` (Task 5 makes it editable).

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/codec.test.ts`, inside `describe('MDT route', …)`, after the test
`'gives no objects table to a preset that never carried one'`:

```ts
  it('reads the markers a preset sets', () => {
    const withMarkers = new Map(preset)
    const value = new Map(asTable(preset.get('value'))!)
    value.set('enemyAssignments', lua([2, lua([5, 8])]))
    withMarkers.set('value', value)
    expect(luaToRoute(withMarkers).markers).toEqual({ '2:5': 8 })
  })

  it('still writes an empty enemyAssignments for a preset that never carried one', () => {
    // What `routeToLua` has always done, which reading markers must not change.
    const out = asTable(routeToLua(luaToRoute(preset)).get('value'))!
    expect(out.get('enemyAssignments')).toEqual(new Map())
  })

  it('exports a marker set on the route', () => {
    const route = { ...luaToRoute(preset), markers: { '2:5': 3 } as const }
    const out = asTable(routeToLua(route).get('value'))!
    expect(out.get('enemyAssignments')).toEqual(lua([2, lua([5, 3])]))
  })
```

In the same file, after the `describe('In-game compatibility, with raid markers', …)` Task 1 added,
add a test inside it:

```ts
  run('hands back the enemyAssignments table it was not asked to change', () => {
    const table = decodeMdtString(raw).table
    const before = asTable(table.get('value'))!.get('enemyAssignments')
    const out = asTable(routeToLua(luaToRoute(table)).get('value'))!
    // The same table, not an equal one: that is what "byte for byte" means here, as for objects.
    expect(out.get('enemyAssignments')).toBe(before)
  })
```

In `src/lib/mdt/route.test.ts`, inside `describe('emptyRoute', …)`:

```ts
  it('carries no marker', () => {
    expect(emptyRoute(SLUG, MDT_INDEX).markers).toEqual({})
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/mdt/codec.test.ts src/lib/mdt/route.test.ts`
Expected: FAIL. `route.markers` is `undefined`, and the export test finds an empty table.

- [ ] **Step 3: Carry markers on the route**

In `src/lib/mdt/route.ts`:

1. Import: `import { luaToMarkers, markersToLua, type Markers } from './markers'`.
2. In the header comment's first paragraph, "We keep the original Lua table and rewrite only
   `value.pulls` and `objects`" becomes "We keep the original Lua table and rewrite only
   `value.pulls`, `objects` and, where a marker changed, `value.enemyAssignments`".
3. In `interface Route`, after `objects`:

```ts
  /**
   * The raid target marker on each clone that carries one, by `cloneKey`. Read out of `source` on
   * import; exported by patching the source's own table, so an untouched marker leaves byte for
   * byte. See `markers.ts`.
   */
  markers: Markers
```

4. In `luaToRoute`'s return, after `objects: luaToObjects(table),`: `markers: luaToMarkers(table),`
5. In `routeToLua`, replace
   `if (!value.has('enemyAssignments')) value.set('enemyAssignments', new Map())` with:

```ts
  // Patched rather than rebuilt: an untouched table goes back out as the very one that came in,
  // and a preset that never carried one still gets the empty table MDT itself would create.
  value.set('enemyAssignments', markersToLua(route.source, route.markers))
```

6. In `emptyRoute`, add `markers: {}` after `objects: []`.

In `src/lib/mdt/useRouteDoc.ts`:

1. Import: `import { luaToMarkers } from './markers'`.
2. In `readRoute`'s return, after `objects,`:

```ts
    markers: source ? luaToMarkers(source) : {},
```

3. In the hook's initial `useState<Route>`, after `objects: [],`: `markers: {},`

In `src/lib/mdt/route.test.ts`, add `markers: {},` after each of the four `objects: [],` lines in
the `Route` literals.

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run src/lib/mdt --reporter=verbose`
Expected: PASS, the fixture tests not skipped.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: no error. A `Route` literal the steps above missed fails here.

- [ ] **Step 6: Document the codec**

In `.claude/skills/mdt-pipeline/SKILL.md`, section *Never lose what we cannot edit*: the sentence
"We know how to edit `value.pulls` and, since the object editing slice, `objects`." becomes "We know
how to edit `value.pulls`, `objects` and `value.enemyAssignments`, MDT's raid target markers." Add
this paragraph after the one about `objects`:

```markdown
`value.enemyAssignments` is patched rather than rebuilt. `markersToLua` (`markers.ts`) compares the
route's markers with what `luaToMarkers` read out of the source and changes only the clones that
differ, on copies. With no difference it hands back the source's own value. A changed table is
re-sorted, integer keys ascending, because the CBOR layer writes a table as an array only when its
keys run 1..n in that order, which is how MDT writes a Lua sequence. See
[the raid markers design](../../../docs/plans/2026-12-14-raid-markers-design.md).
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/mdt/route.ts src/lib/mdt/useRouteDoc.ts src/lib/mdt/codec.test.ts src/lib/mdt/route.test.ts .claude/skills/mdt-pipeline/SKILL.md
git commit -F <message file>
```

Subject: `Carry raid markers on the route, from import to export`. Body: an imported marker used to
survive only because nothing touched the table; now the route reads it, and the export still hands
an untouched table back as the same object.

---

### Task 4: One helper adopts a key from the preset

A refactor: no behaviour changes, and no test is added. The adoption tests already in
`useRouteDoc.test.tsx` (`describe('Objects in the document')` and `describe('Undoing my own object
edits')`) are what guard it.

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (`withObjects`, lines 474-495)

**Interfaces:**
- Produces, inside the hook: `withAdopted<T>(spec: Adopted<T>, fn: (stored: T) => void): void`, with

```ts
interface Adopted<T> {
  key: string
  origin: string
  create: () => T
  adopt: (stored: T, source: LuaTable) => void
}
```

- [ ] **Step 1: Run the guarding tests**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, with the `runBothFixtures` and `runDrawn` tests run, not skipped. Note the count.

- [ ] **Step 2: Extract the helper**

In `src/lib/mdt/useRouteDoc.ts`, after `type ObjectMap = Y.Map<unknown>` (line 98), add:

```ts
/**
 * A key of the route's map that starts life as a reading of the imported preset.
 *
 * Absent until the first edit, which adopts what `source` carries into it and then applies
 * itself, in one transaction. While it is absent, `readRoute` derives the same data from `source`,
 * so a session that never edits it leaves the document as it was. `importRoute` and `reset` delete
 * the key in their own transactions: an adopted key is a reading of the previous preset and must
 * not outlive it.
 *
 * `objects` is one such key. A feature that edits something else the preset carries describes
 * its key the same way and goes through `withAdopted`, so adoption, undo and the deletions above
 * keep one shape. See `docs/plans/2026-12-14-raid-markers-design.md`, decision 3.
 */
interface Adopted<T> {
  key: string
  /** The origin every edit of this key passes to `doc.transact`, which is how undo finds it. */
  origin: string
  /** An empty instance, set under `key` before `adopt` fills it. */
  create: () => T
  /** Fills the instance `create` made, once it is in the document, with what the preset carries. */
  adopt: (stored: T, source: LuaTable) => void
}
```

Replace lines 474-495, the `withObjects` doc comment and callback, with the block below. The block
carries that doc comment word for word, above `withObjects`: it stays true, and AGENTS.md forbids
removing a comment that is not false.

```ts
  /**
   * Runs `fn` against one adopted key of the route's map, creating it from `source` on the first
   * call. Set under the key before it is filled, the order the object array has always been
   * adopted in.
   */
  const withAdopted = useCallback(
    <T>(spec: Adopted<T>, fn: (stored: T) => void) => {
      const root = doc.getMap('route')
      doc.transact(() => {
        let stored = root.get(spec.key) as T | undefined
        if (!stored) {
          stored = spec.create()
          root.set(spec.key, stored)
          const source = decodeSource(root.get('source') as string | undefined)
          if (source) spec.adopt(stored, source)
        }
        fn(stored)
      }, spec.origin)
    },
    [doc],
  )

  /**
   * Runs `fn` against the document's object array, creating it on the first call by adopting
   * everything the preset carried. Adoption is deliberately lazy: a session that never edits an
   * object leaves the document exactly as it was before this key existed, and `readRoute` goes
   * on deriving the objects from `source`.
   */
  const withObjects = useCallback(
    (fn: (objects: Y.Array<ObjectMap>) => void) =>
      withAdopted<Y.Array<ObjectMap>>(
        {
          key: 'objects',
          origin: OBJECT_EDIT,
          create: () => new Y.Array<ObjectMap>(),
          adopt: (stored, source) =>
            stored.push(luaToObjects(source).map((o) => storeObject(o, nextObjectId()))),
        },
        fn,
      ),
    [withAdopted, nextObjectId],
  )
```

- [ ] **Step 3: Run the guarding tests again**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, the same count as Step 1, no console output.

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`
Expected: no error.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts
git commit -F <message file>
```

Subject: `Adopt a key from the imported preset through one helper`. Body: objects were the only key
adopted lazily from `source`; markers are next and later features may follow (decision 3), so the
creation, the adoption and the origin live in one place.

---

### Task 5: The document holds markers

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `withAdopted` from Task 4; `luaToMarkers`, `Markers`, `RaidMarker` from Task 2.
- Produces:
  - `export const MARKER_EDIT = 'marker-edit'`
  - on `RouteActions`: `setMarker(ref: CloneRef, marker: RaidMarker | null): void` and `clearMarkers(): void`
  - `route.markers` follows the document's `markers` key once a marker edit has adopted it.

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/useRouteDoc.test.tsx`:

1. Add to the imports: `import { luaToMarkers } from './markers'`.
2. After the definition of `drawnHere`, add:

```ts
/**
 * A real MDT export carrying raid target markers: see `__fixtures__/README.md`. It is mounted on
 * its own dungeon, which `luaToRoute` names, rather than grafted onto this file's: a marker's key
 * is a clone of that dungeon.
 */
const markedFixture = path.join(__dirname, '__fixtures__', 'real-export-markers.txt')
const marked = fs.existsSync(markedFixture) ? fs.readFileSync(markedFixture, 'utf8').trim() : ''
const runMarked = marked ? it : it.skip
const markedRoute = marked ? luaToRoute(decodeMdtString(marked).table) : undefined
if (markedRoute) await loadDungeon(markedRoute.slug, 'en')
const mountMarked = () => renderHook(() => useRouteDoc(markedRoute!.slug, markedRoute!.mdtIndex))
/** A clone of the marked dungeon that the export leaves unmarked. */
const unmarkedRef = () => {
  const key = [...getLookup(markedRoute!.slug)!.cloneByKey.keys()].find((k) => !(k in markedRoute!.markers))!
  const [enemyIdx, cloneIdx] = key.split(':').map(Number)
  return { ref: { enemyIdx, cloneIdx }, key }
}
```

3. After `describe('Objects in the document', …)`, add:

```ts
describe('Raid markers in the document', () => {
  const ref = packA[0]
  const key = cloneKey(ref.enemyIdx, ref.cloneIdx)
  const other = packB[0]
  const otherKey = cloneKey(other.enemyIdx, other.cloneIdx)

  it('starts with no marker', () => {
    const { result } = mount()
    expect(result.current.route.markers).toEqual({})
  })

  it('sets a marker on one clone', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    expect(result.current.route.markers).toEqual({ [key]: 8 })
  })

  it('changes a marker, and takes it off with null', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(ref, 2))
    expect(result.current.route.markers).toEqual({ [key]: 2 })
    act(() => result.current.actions.setMarker(ref, null))
    expect(result.current.route.markers).toEqual({})
  })

  it('clears every marker', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(other, 1))
    act(() => result.current.actions.clearMarkers())
    expect(result.current.route.markers).toEqual({})
  })

  it('writes nothing for an edit that changes nothing', () => {
    // No adoption, and no undo step that would take back nothing.
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, null))
    act(() => result.current.actions.clearMarkers())
    expect(result.current.canUndo).toBe(false)
  })

  it('saves a marker with the route, and finds it on the next mount', () => {
    const first = mount()
    act(() => first.result.current.actions.setMarker(ref, 4))
    first.unmount()
    const second = mount()
    expect(second.result.current.route.markers).toEqual({ [key]: 4 })
  })

  it('forgets every marker on reset', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 4))
    act(() => result.current.actions.reset())
    expect(result.current.route.markers).toEqual({})
  })

  it('replicates a marker to a peer', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('MARKSYNC', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('MARKSYNC', 'guest'))

    act(() => host.result.current.actions.setMarker(ref, 3))
    act(() => host.result.current.actions.setMarker(other, 6))

    await waitFor(() => expect(guest.result.current.route.markers).toEqual({ [key]: 3, [otherKey]: 6 }))

    host.unmount()
    guest.unmount()
  })

  runMarked('shows an imported route’s markers before anything is edited', () => {
    // Whether the `markers` key exists cannot be seen from outside: the hook exposes no `doc`, as
    // `Objects in the document` notes, and a marker has no `id` to betray its adoption. What can
    // be seen is covered here and below: an untouched import reads its markers from `source` and
    // exports `source`'s own table, the first edit keeps them, and undoing it gives them back.
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    expect(result.current.route.markers).toEqual(luaToMarkers(decodeMdtString(marked).table))
  })

  runMarked('exports the markers of an untouched import as the very table it was handed', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    const source = result.current.route.source!
    const out = asTable(routeToLua(result.current.route).get('value'))!
    expect(out.get('enemyAssignments')).toBe(asTable(source.get('value'))!.get('enemyAssignments'))
  })

  runMarked('keeps the imported markers when the first edit adopts them', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    const { ref: fresh, key: freshKey } = unmarkedRef()
    act(() => result.current.actions.setMarker(fresh, 5))
    expect(result.current.route.markers).toEqual({ ...markedRoute!.markers, [freshKey]: 5 })
  })

  runMarked('forgets adopted markers on re-import, so the preset’s own come back', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    act(() => result.current.actions.setMarker(unmarkedRef().ref, 5))
    act(() => void result.current.actions.importRoute(marked))
    expect(result.current.route.markers).toEqual(markedRoute!.markers)
  })
})
```

4. After `describe('Undoing my own object edits', …)`, add:

```ts
describe('Undoing my own marker edits', () => {
  const ref = packA[0]
  const key = cloneKey(ref.enemyIdx, ref.cloneIdx)
  const other = packB[0]
  const otherKey = cloneKey(other.enemyIdx, other.cloneIdx)

  it('takes back a marker I set, and redoes it', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
    act(() => result.current.actions.redo())
    expect(result.current.route.markers).toEqual({ [key]: 8 })
  })

  it('brings back every marker Clear all removed', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(other, 1))
    act(() => result.current.actions.clearMarkers())
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({ [key]: 8, [otherKey]: 1 })
  })

  it('keeps objects and markers on one stack, in the order they were made', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'first' }))
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
    expect(result.current.route.objects).toHaveLength(1)
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toHaveLength(0)
  })

  runMarked('undoing the first marker edit gives back the imported markers', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    act(() => result.current.actions.clearMarkers())
    expect(result.current.route.markers).toEqual({})
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual(markedRoute!.markers)
  })

  /** Two peers over `BroadcastChannel`, as `'does not undo a peer’s object'` connects them. */
  it('does not undo a peer’s marker', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('MARKUNDO', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('MARKUNDO', 'guest'))

    act(() => guest.result.current.actions.setMarker(ref, 7))
    await waitFor(() => expect(host.result.current.route.markers).toEqual({ [key]: 7 }))

    // The peer's edit arrives with the provider as its origin, never `MARKER_EDIT`.
    expect(host.result.current.canUndo).toBe(false)

    host.unmount()
    guest.unmount()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx`
Expected: FAIL. `actions.setMarker` and `actions.clearMarkers` are not functions.

- [ ] **Step 3: Hold markers in the document**

In `src/lib/mdt/useRouteDoc.ts`:

1. Imports: `CloneRef` and `LuaTable` are already imported. Change the markers import from Task 3
   to `import { luaToMarkers, type Markers, type RaidMarker } from './markers'`.
2. After `export const OBJECT_EDIT = 'object-edit'`, add:

```ts
/**
 * The origin every marker edit passes to `doc.transact`. It joins `OBJECT_EDIT` in the
 * `UndoManager`'s `trackedOrigins`, so one stack takes back this session's own objects and markers,
 * in the order they were made, and nothing of a peer's or a pull's.
 */
export const MARKER_EDIT = 'marker-edit'
```

3. After `type ObjectMap = Y.Map<unknown>`, add:

```ts
/** The markers in the document: MDT's 1..8 by `cloneKey`, merged clone by clone between peers. */
type MarkerMap = Y.Map<number>
```

4. In the `Adopted` doc comment from Task 4, "`objects` is one such key." becomes "`objects` and
   `markers` are two such keys."
5. Before `readRoute`, add:

```ts
/**
 * The route's markers: the document's own once a marker edit has adopted them, and until then a
 * reading of `source`, exactly as `objects` is read.
 */
function readMarkers(root: Y.Map<unknown>, source: LuaTable | undefined): Markers {
  const stored = root.get('markers') as MarkerMap | undefined
  if (stored) return stored.toJSON() as Markers
  return source ? luaToMarkers(source) : {}
}
```

6. In `readRoute`, replace `markers: source ? luaToMarkers(source) : {},` with
   `markers: readMarkers(root, source),`.
7. In `interface RouteActions`, after `removeObject`:

```ts
  /**
   * Sets one clone's raid marker, or takes it off with `null`. Adopts the preset's markers into the
   * document first, if that has not happened yet. An edit that changes nothing writes nothing.
   */
  setMarker(ref: CloneRef, marker: RaidMarker | null): void
  /**
   * Takes off every marker the route shows. A value `luaToMarkers` cannot read stays in `source`,
   * untouched: we do not delete what we cannot show.
   */
  clearMarkers(): void
```

8. After the `withObjects` callback, add:

```ts
  /** Runs `fn` against the document's markers, adopting the preset's on the first call. */
  const withMarkers = useCallback(
    (fn: (markers: MarkerMap) => void) =>
      withAdopted<MarkerMap>(
        {
          key: 'markers',
          origin: MARKER_EDIT,
          create: () => new Y.Map<number>(),
          adopt: (stored, source) => {
            for (const [key, marker] of Object.entries(luaToMarkers(source))) stored.set(key, marker)
          },
        },
        fn,
      ),
    [withAdopted],
  )

  /** The markers as the route shows them right now, read from the document rather than from state. */
  const currentMarkers = useCallback(() => {
    const root = doc.getMap('route')
    return readMarkers(root, decodeSource(root.get('source') as string | undefined))
  }, [doc])
```

9. In the `UndoManager`'s options, `trackedOrigins: new Set([OBJECT_EDIT]),` becomes
   `trackedOrigins: new Set([OBJECT_EDIT, MARKER_EDIT]),`. In its doc comment, "`trackedOrigins`
   names `OBJECT_EDIT` explicitly" becomes "`trackedOrigins` names `OBJECT_EDIT` and `MARKER_EDIT`
   explicitly", and the heading line "Undo covers this session's own object edits and nothing else."
   becomes "Undo covers this session's own object and marker edits and nothing else."
10. In `importRoute`'s transaction, after `root.delete('objects')`:

```ts
          // The same reasoning holds for adopted markers: they are a reading of the previous
          // `source`, and must give way to the new one's.
          root.delete('markers')
```

11. In `reset`'s transaction, after `root.delete('objects')`: `root.delete('markers')`.
12. In the `actions` object, after `removeObject`:

```ts
      setMarker: (ref, marker) => {
        // Nothing to change means nothing written: no adoption, and no undo step that takes back
        // nothing. `None` on a clone with no marker is the common case.
        if ((currentMarkers()[refKey(ref)] ?? null) === marker) return
        withMarkers((markers) => {
          if (marker === null) markers.delete(refKey(ref))
          else markers.set(refKey(ref), marker)
        })
      },

      clearMarkers: () => {
        if (Object.keys(currentMarkers()).length === 0) return
        withMarkers((markers) => markers.clear())
      },
```

13. Add `withMarkers` and `currentMarkers` to the `actions` `useMemo` dependency array.

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, the `runMarked` tests run, no console output.

- [ ] **Step 5: Typecheck and the whole suite**

Run: `npm run typecheck`, then `npm test`
Expected: no error; every test passes.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -F <message file>
```

Subject: `Hold raid markers in the route document, adopted on their first edit`. Body: peers see a
marker the moment it is set, which MDT's own session does not do; per-clone keys merge per clone;
undo covers markers so *Clear all* needs no confirmation (decisions 3 and 4).

---

### Task 6: Draw markers on the map

**Files:**
- Create: `src/components/map/MarkerGlyph.tsx`
- Modify: `src/components/map/DungeonMap.tsx` (`Props`, the `Blip` call, `BlipProps`, `Blip`)
- Test: `src/components/map/DungeonMap.test.tsx`

**Interfaces:**
- Consumes: `RAID_MARKERS`, `Markers`, `RaidMarker` from Task 2.
- Produces:
  - `MarkerGlyph({ marker, x?, y?, size }: { marker: RaidMarker; x?: number; y?: number; size: number })`,
    an SVG `<g>`; `size` is the width of its -1..1 box in the parent's units.
  - `DungeonMap` prop `markers?: Markers`. Each marked blip holds a `<g data-marker="<n>">`.

- [ ] **Step 1: Write the failing tests**

In `src/components/map/DungeonMap.test.tsx`, add to the imports
`import { RAID_MARKERS, type Markers, type RaidMarker } from '../../lib/mdt/markers'`, then add at
the end of the file:

```ts
describe('Raid markers', () => {
  const blipOf = (container: HTMLElement, key: string) => container.querySelector(`[data-clone="${key}"]`)!

  it('draws a marked clone’s marker over its blip', () => {
    const { container } = mount({ markers: { [firstKey]: 8 } })
    expect(blipOf(container, firstKey).querySelector('[data-marker="8"]')).toBeTruthy()
  })

  it('marks no other blip', () => {
    const { container } = mount({ markers: { [firstKey]: 8 } })
    expect(container.querySelectorAll('[data-marker]')).toHaveLength(1)
  })

  it('draws none when given none, as the codex tab gives none', () => {
    const { container } = mount()
    expect(container.querySelectorAll('[data-marker]')).toHaveLength(0)
  })

  it('draws each marker in MDT’s colour', () => {
    // Clones the map actually draws: a clone on another floor has no blip to carry a marker.
    const keys = blips(mount().container)
      .slice(0, 8)
      .map((b) => b.getAttribute('data-clone')!)
    cleanup()
    const markers: Markers = Object.fromEntries(keys.map((k, i) => [k, (i + 1) as RaidMarker]))
    const { container } = mount({ markers })
    keys.forEach((k, i) => {
      const shape = blipOf(container, k).querySelector(`[data-marker="${i + 1}"] path`)!
      expect(shape.getAttribute('fill')).toBe(RAID_MARKERS[i].color)
    })
  })

  it('centres the marker on the blip, at 60 % of its diameter, as MDT does', () => {
    const { container } = mount({ markers: { [firstKey]: 8 } })
    const blip = blipOf(container, firstKey)
    // The portrait's backing disc is the blip's own circle: its centre and radius are the blip's.
    const disc = blip.querySelector('circle[fill="#12161f"]')!
    const r = Number(disc.getAttribute('r'))
    const glyph = blip.querySelector('[data-marker] > g')!
    const [, x, y, scale] = glyph.getAttribute('transform')!.match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/)!
    expect(Number(x)).toBeCloseTo(Number(disc.getAttribute('cx')))
    expect(Number(y)).toBeCloseTo(Number(disc.getAttribute('cy')))
    // `scale` maps the glyph's 2-unit box onto 60 % of the blip's 2r diameter.
    expect(Number(scale)).toBeCloseTo(0.6 * r)
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/map/DungeonMap.test.tsx -t "Raid markers"`
Expected: FAIL, no `[data-marker]` is drawn (the type error on the unknown `markers` prop is not
reported by Vitest, which strips types).

- [ ] **Step 3: Write the glyph**

Create `src/components/map/MarkerGlyph.tsx`:

```tsx
// ABOUTME: One of MDT's eight raid target markers, drawn as an SVG shape in MDT's colour.
// ABOUTME: Shared by the map's blips and the marker palette, so both show the same thing.

import { RAID_MARKERS, type RaidMarker } from '../../lib/mdt/markers'

/**
 * Each marker in a box from -1 to 1, centred on the origin, y pointing down. `shape` is filled in
 * the marker's colour and outlined dark, so it reads over a portrait of any colour; `detail`, where
 * there is one, is drawn over it in the outline's colour.
 *
 * Drawn here rather than taken from the game: its `UI-RaidTargetingIcon_<n>` textures live in the
 * client's storage, not in the addon. See the raid markers design, decision 6.
 */
const SHAPES: Record<RaidMarker, { shape: string; detail?: string }> = {
  1: {
    shape:
      'M0,-1 L0.235,-0.324 L0.951,-0.309 L0.38,0.124 L0.588,0.809 L0,0.4 L-0.588,0.809 L-0.38,0.124 L-0.951,-0.309 L-0.235,-0.324 Z',
  },
  2: { shape: 'M-0.8,0 A0.8,0.8 0 1,0 0.8,0 A0.8,0.8 0 1,0 -0.8,0 Z' },
  3: { shape: 'M0,-1 L0.75,0 L0,1 L-0.75,0 Z' },
  4: { shape: 'M0,-0.95 L0.95,0.75 L-0.95,0.75 Z' },
  // A crescent opening to the right: an outer arc round the left, and a shallower one back.
  5: { shape: 'M0.3,-0.8 A0.85,0.85 0 1,0 0.3,0.8 A0.84,0.84 0 0,1 0.3,-0.8 Z' },
  6: { shape: 'M-0.72,-0.72 H0.72 V0.72 H-0.72 Z' },
  7: {
    shape: 'M-0.9,-0.6 L-0.6,-0.9 L0,-0.3 L0.6,-0.9 L0.9,-0.6 L0.3,0 L0.9,0.6 L0.6,0.9 L0,0.3 L-0.6,0.9 L-0.9,0.6 L-0.3,0 Z',
  },
  8: {
    shape:
      'M0,-0.95 C0.55,-0.95 0.85,-0.6 0.85,-0.15 C0.85,0.2 0.65,0.35 0.5,0.4 L0.5,0.8 L-0.5,0.8 L-0.5,0.4 C-0.65,0.35 -0.85,0.2 -0.85,-0.15 C-0.85,-0.6 -0.55,-0.95 0,-0.95 Z',
    // Two eyes and a nose.
    detail:
      'M-0.48,-0.1 A0.2,0.2 0 1,0 -0.08,-0.1 A0.2,0.2 0 1,0 -0.48,-0.1 Z M0.08,-0.1 A0.2,0.2 0 1,0 0.48,-0.1 A0.2,0.2 0 1,0 0.08,-0.1 Z M0,0.15 L0.1,0.35 L-0.1,0.35 Z',
  },
}

const OUTLINE = '#0b0d12'

export default function MarkerGlyph({
  marker,
  x = 0,
  y = 0,
  size,
}: {
  marker: RaidMarker
  x?: number
  y?: number
  /** The width of the glyph's -1..1 box, in the parent's units. */
  size: number
}) {
  const { shape, detail } = SHAPES[marker]
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 2})`}>
      <path d={shape} fill={RAID_MARKERS[marker - 1].color} stroke={OUTLINE} strokeWidth={0.14} strokeLinejoin="round" />
      {detail && <path d={detail} fill={OUTLINE} />}
    </g>
  )
}
```

- [ ] **Step 4: Draw it on the blips**

In `src/components/map/DungeonMap.tsx`:

1. Imports: `import type { Markers, RaidMarker } from '../../lib/mdt/markers'` and
   `import MarkerGlyph from './MarkerGlyph'`.
2. In `interface Props`, after `objects?: MdtObject[]`:

```ts
  /** Each marked clone's raid marker, by `cloneKey`. Route mode only: they belong to the route. */
  markers?: Markers
```

3. Destructure `markers` in `DungeonMap`'s parameters, after `objects,`.
4. In the `<Blip … />` call, after `mark={pullMarks?.get(key)}`: `marker={markers?.[key]}`.
5. In `interface BlipProps`, after `mark?: PullMark`:

```ts
  /** The raid marker set on this clone, if any. */
  marker?: RaidMarker
```

6. Destructure `marker` in `Blip`'s parameters, after `mark,`.
7. In `Blip`'s JSX, between the pull-colour `<circle … strokeWidth={…} />` and the comment that
   begins `{/* No pull number here`, add:

```tsx
      {/* Centred and 60 % of the blip's diameter, as MDT draws its own (`DungeonEnemies.lua:95-109`):
          over the pull's colour, which it is meant to stand out from, and under the pips. */}
      {marker && (
        <g data-marker={marker} className="pointer-events-none">
          <MarkerGlyph marker={marker} x={x} y={y} size={r * 1.2} />
        </g>
      )}
```

- [ ] **Step 5: Run them to see them pass**

Run: `npx vitest run src/components/map/DungeonMap.test.tsx --reporter=verbose`
Expected: PASS, the whole file, no console output.

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: no error.

- [ ] **Step 7: Commit**

```bash
git add src/components/map/MarkerGlyph.tsx src/components/map/DungeonMap.tsx src/components/map/DungeonMap.test.tsx
git commit -F <message file>
```

Subject: `Draw raid markers on the map's blips`. Body: glyphs drawn here in MDT's colours rather
than the game's textures, which the addon does not ship (decision 6); centred and sized as MDT
draws its own.

---

### Task 7: The marker palette and the marker tool

**Files:**
- Create: `src/components/route/MarkerPalette.tsx`
- Test: `src/components/route/MarkerPalette.test.tsx`
- Modify: `src/components/route/ObjectToolbar.tsx`, `src/components/route/ObjectToolbar.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Modify: `src/routes/DungeonPage.tsx` (the chosen marker, and the toolbar's new props)

**Interfaces:**
- Consumes: `RAID_MARKERS`, `RaidMarker` from Task 2; `actions.clearMarkers`, `route.markers` from
  Task 5; `MarkerGlyph` from Task 6.
- Produces:
  - `chosenMarker: RaidMarker | null` state in `DungeonPage`, default `DEFAULT_MARKER`
  - `export const DEFAULT_MARKER: RaidMarker = 8` in `MarkerPalette.tsx`
  - `MarkerPalette({ marker, onMarker, canClear, onClear })`, with `marker: RaidMarker | null`
  - `Tool` gains `'marker'`; `ObjectToolbar` gains the props `marker: RaidMarker | null`,
    `onMarker: (marker: RaidMarker | null) => void`, `canClearMarkers: boolean`, `onClearMarkers: () => void`
  - i18n keys `map.toolMarker`, `map.markerNone`, `map.markersClear`, `map.markerNote`,
    `marker.star` … `marker.skull`

- [ ] **Step 1: Add the strings**

Damien confirmed the French marker names against the game client's menu. The clear action takes
the wording of MDT's own menu, *Clear all Markers* / *Effacer les marqueurs*.

In `src/lib/i18n/en.ts`, after `'map.toolErase': 'Erase',`:

```ts
  'map.toolMarker': 'Raid marker',
```

and after `'map.notePlaceHint': 'Click the map to place a note.',`:

```ts
  'map.markerNone': 'None',
  'map.markersClear': 'Clear all markers',
  'map.markerNote': 'A planning note: nothing marks the mob in game.',
  // Interface words, not pipeline labels: MDT reads these names from the game client's globals
  // (`RAID_TARGET_<n>`), which no MDT locale file or Wowhead label carries. See the raid markers
  // design, decision 7.
  'marker.star': 'Star',
  'marker.circle': 'Circle',
  'marker.diamond': 'Diamond',
  'marker.triangle': 'Triangle',
  'marker.moon': 'Moon',
  'marker.square': 'Square',
  'marker.cross': 'Cross',
  'marker.skull': 'Skull',
```

In `src/lib/i18n/fr.ts`, at the same two places:

```ts
  'map.toolMarker': 'Marqueur de raid',
```

```ts
  'map.markerNone': 'Aucun',
  'map.markersClear': 'Effacer les marqueurs',
  'map.markerNote': 'Une note de plan : rien ne marque le mob en jeu.',
  'marker.star': 'Étoile',
  'marker.circle': 'Cercle',
  'marker.diamond': 'Losange',
  'marker.triangle': 'Triangle',
  'marker.moon': 'Lune',
  'marker.square': 'Carré',
  'marker.cross': 'Croix',
  'marker.skull': 'Crâne',
```

Run: `npm run typecheck`
Expected: no error; a key missing from `fr.ts` would fail here.

- [ ] **Step 2: Write the failing palette tests**

Create `src/components/route/MarkerPalette.test.tsx`:

```tsx
// ABOUTME: Tests the marker palette: which marker the next tap sets, None, and Clear all.
// ABOUTME: Stateless — the page owns the chosen marker, and this only says which one is showing.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { RaidMarker } from '../../lib/mdt/markers'
import { renderEn, renderFr } from '../../test/render'
import MarkerPalette from './MarkerPalette'

afterEach(cleanup)

const NAMES = ['Star', 'Circle', 'Diamond', 'Triangle', 'Moon', 'Square', 'Cross', 'Skull']

const mount = (over: Partial<React.ComponentProps<typeof MarkerPalette>> = {}) =>
  renderEn(<MarkerPalette marker={8} onMarker={() => {}} canClear={false} onClear={() => {}} {...over} />)

describe('MarkerPalette', () => {
  it('offers the eight markers by name, None and Clear all', () => {
    mount()
    for (const name of [...NAMES, 'None', 'Clear all markers']) {
      expect(screen.getByRole('button', { name })).toBeDefined()
    }
  })

  it('says which marker is chosen', () => {
    mount({ marker: 1 })
    expect(screen.getByRole('button', { name: 'Star' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Skull' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'None' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('says None is chosen when no marker is', () => {
    mount({ marker: null })
    expect(screen.getByRole('button', { name: 'None' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('reports the marker picked, and null for None', () => {
    const picked: (RaidMarker | null)[] = []
    mount({ onMarker: (m) => picked.push(m) })
    fireEvent.click(screen.getByRole('button', { name: 'Moon' }))
    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    expect(picked).toEqual([5, null])
  })

  it('disables Clear all while there is nothing to clear', () => {
    mount({ canClear: false })
    expect(screen.getByRole('button', { name: 'Clear all markers' }).hasAttribute('disabled')).toBe(true)
  })

  it('clears when there is something to clear', () => {
    let cleared = 0
    mount({ canClear: true, onClear: () => (cleared += 1) })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all markers' }))
    expect(cleared).toBe(1)
  })

  it('says a marker is only a planning note', () => {
    mount()
    expect(screen.getByText('A planning note: nothing marks the mob in game.')).toBeDefined()
  })

  it('names the markers in French for a French reader', () => {
    renderFr(<MarkerPalette marker={8} onMarker={() => {}} canClear={false} onClear={() => {}} />)
    expect(screen.getByRole('button', { name: 'Crâne' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Effacer les marqueurs' })).toBeDefined()
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/components/route/MarkerPalette.test.tsx`
Expected: FAIL, the module `./MarkerPalette` does not exist.

- [ ] **Step 4: Write the palette**

Create `src/components/route/MarkerPalette.tsx`:

```tsx
// ABOUTME: The marker tool's palette: the eight raid markers, None, and Clear all.
// ABOUTME: Stateless — the page owns which marker the next tap sets.

import { useI18n } from '../../lib/i18n/context'
import { RAID_MARKERS, type RaidMarker } from '../../lib/mdt/markers'
import MarkerGlyph from '../map/MarkerGlyph'

/**
 * What a tap sets until someone picks otherwise. The skull: the marker a group reads as "this one
 * first", and the last of MDT's eight.
 */
export const DEFAULT_MARKER: RaidMarker = 8

export default function MarkerPalette({
  marker,
  onMarker,
  canClear,
  onClear,
}: {
  /** The marker the next tap sets, or `null` for *None*, which takes a marker off. */
  marker: RaidMarker | null
  onMarker: (marker: RaidMarker | null) => void
  /** Whether the route carries any marker, which is all *Clear all* could take off. */
  canClear: boolean
  onClear: () => void
}) {
  const { t } = useI18n()

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {RAID_MARKERS.map(({ marker: candidate, name }) => {
          const active = candidate === marker
          const label = t(`marker.${name}`)
          return (
            <button
              key={candidate}
              aria-pressed={active}
              aria-label={label}
              title={label}
              onClick={() => onMarker(candidate)}
              className={`flex h-7 w-7 items-center justify-center rounded border transition ${
                active ? 'border-gold-400 ring-2 ring-gold-400/60' : 'border-ink-700 hover:border-ink-500'
              }`}
            >
              <svg viewBox="-1.1 -1.1 2.2 2.2" width={18} height={18} aria-hidden="true">
                <MarkerGlyph marker={candidate} size={2} />
              </svg>
            </button>
          )
        })}
      </div>
      <div className="flex gap-1">
        <button
          aria-pressed={marker === null}
          onClick={() => onMarker(null)}
          className={`flex-1 rounded border px-2 py-1 text-xs transition ${
            marker === null ? 'border-gold-400 bg-gold-500/15 text-gold-400' : 'border-ink-700 text-ink-300 hover:border-ink-500'
          }`}
        >
          {t('map.markerNone')}
        </button>
        <button
          onClick={onClear}
          disabled={!canClear}
          className="flex-1 rounded border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:border-ink-500 disabled:opacity-40"
        >
          {t('map.markersClear')}
        </button>
      </div>
      {/* MDT says this once, in a dialog, the first time a marker is set. Here it stays in sight
          for as long as the tool is up, and costs no click. */}
      <p className="text-[11px] text-ink-500">{t('map.markerNote')}</p>
    </div>
  )
}
```

- [ ] **Step 5: Run them to see them pass**

Run: `npx vitest run src/components/route/MarkerPalette.test.tsx --reporter=verbose`
Expected: PASS, no console output.

- [ ] **Step 6: Write the failing toolbar tests**

In `src/components/route/ObjectToolbar.test.tsx`:

1. In `mount`'s defaults, after `onRedo={() => {}}`, add:

```tsx
      marker={8}
      onMarker={() => {}}
      canClearMarkers={false}
      onClearMarkers={() => {}}
```

2. In `'offers every tool'`, the list becomes `['Note', 'Arrow', 'Draw', 'Raid marker', 'Select', 'Erase']`.
3. In `'hides the brush under the tools that place, pick up and rub out'`, the list becomes
   `['note', 'select', 'erase', 'marker'] as const`.
4. Add:

```tsx
  it('shows the marker palette under the marker tool only', () => {
    mount({ tool: 'freehand' })
    expect(screen.queryByRole('button', { name: 'Skull' })).toBeNull()

    cleanup()
    mount({ tool: 'marker' })
    expect(screen.getByRole('button', { name: 'Skull' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('reports the marker picked and Clear all', () => {
    const picked: (number | null)[] = []
    let cleared = 0
    mount({ tool: 'marker', canClearMarkers: true, onMarker: (m) => picked.push(m), onClearMarkers: () => (cleared += 1) })
    fireEvent.click(screen.getByRole('button', { name: 'Cross' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all markers' }))
    expect(picked).toEqual([7])
    expect(cleared).toBe(1)
  })
```

- [ ] **Step 7: Run them to see them fail**

Run: `npx vitest run src/components/route/ObjectToolbar.test.tsx`
Expected: FAIL. There is no *Raid marker* button and no palette.

- [ ] **Step 8: Add the tool**

In `src/components/route/ObjectToolbar.tsx`:

1. The second ABOUTME line becomes `// ABOUTME: Stateless — the page owns the active tool and the brush and marker it uses.`
2. Imports: `import type { RaidMarker } from '../../lib/mdt/markers'` and
   `import MarkerPalette from './MarkerPalette'`.
3. `export type Tool = 'note' | 'arrow' | 'freehand' | 'select' | 'erase' | 'marker'`
4. In `TOOLS`, after the `freehand` entry: `{ tool: 'marker', key: 'map.toolMarker', glyph: '☠' },`
5. Add to the destructured props, after `onRedo,`: `marker, onMarker, canClearMarkers, onClearMarkers,`
   and to the props type, after `onRedo: () => void`:

```ts
  /** The marker the next tap sets, or `null` for *None*. */
  marker: RaidMarker | null
  onMarker: (marker: RaidMarker | null) => void
  /** Whether the route carries any marker for *Clear all* to take off. */
  canClearMarkers: boolean
  onClearMarkers: () => void
```

6. After the `BrushControls` block, before the closing `</div>`:

```tsx
      {/* Only under the marker tool: the palette says what the next tap on a mob sets. */}
      {tool === 'marker' && (
        <MarkerPalette marker={marker} onMarker={onMarker} canClear={canClearMarkers} onClear={onClearMarkers} />
      )}
```

- [ ] **Step 9: Run them to see them pass**

Run: `npx vitest run src/components/route --reporter=verbose`
Expected: PASS, no console output.

- [ ] **Step 10: Give the toolbar its props on the page**

The toolbar's new props are required, so the page passes them in this task and every commit
typechecks. A tap still adds a pack to the pull here: Task 8 changes that.

In `src/routes/DungeonPage.tsx`:

1. Imports: `import type { RaidMarker } from '../lib/mdt/markers'` and
   `import { DEFAULT_MARKER } from '../components/route/MarkerPalette'`.
2. After `const [size, setSize] = useState(DEFAULT_SIZE)`:

```ts
  /**
   * The marker the next tap sets, or `null` for *None*. Local, as the brush is, and for the same
   * reason: a preference about the next tap, not part of the route.
   */
  const [chosenMarker, setChosenMarker] = useState<RaidMarker | null>(DEFAULT_MARKER)
```

3. In the `<ObjectToolbar … />` props, after `onRedo={actions.redo}`:

```tsx
              marker={chosenMarker}
              onMarker={setChosenMarker}
              canClearMarkers={Object.keys(route.markers).length > 0}
              onClearMarkers={actions.clearMarkers}
```

- [ ] **Step 11: Typecheck and the page's tests**

Run: `npm run typecheck`, then `npx vitest run src/routes/DungeonPage.test.tsx`
Expected: no error; every test passes, the toolbar now offering six tools.

- [ ] **Step 12: Commit**

```bash
git add src/components/route/MarkerPalette.tsx src/components/route/MarkerPalette.test.tsx src/components/route/ObjectToolbar.tsx src/components/route/ObjectToolbar.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts src/routes/DungeonPage.tsx
git commit -F <message file>
```

Subject: `Add a marker tool with its palette`. Body: a tool rather than MDT's right-click menu,
because a phone has no right-click and the right-click already pins a card (decision 5); the names
are interface words because no pipeline source carries them (decision 7).

---

### Task 8: The page sets markers

**Files:**
- Modify: `src/routes/DungeonPage.tsx`
- Test: `src/routes/DungeonPage.test.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: `actions.setMarker`, `route.markers` (Task 5); `DungeonMap`'s `markers` prop (Task 6);
  the `chosenMarker` state and the toolbar's marker props, already on the page (Task 7).

- [ ] **Step 1: Write the failing tests**

In `src/routes/DungeonPage.test.tsx`, after `describe('The drawing tools', …)`, add:

```tsx
describe('Raid markers', () => {
  /** RoutePanel's forces row, as `The mob panel` reads it above: a pull change shows up in it. */
  const forcesRow = (container: HTMLElement) =>
    container.querySelector('[data-standing]')!.parentElement!.previousElementSibling as HTMLElement
  const blipsOf = (container: HTMLElement) => container.querySelectorAll('[data-clone]')
  const markersOn = (container: HTMLElement) => container.querySelectorAll('[data-clone] [data-marker]')

  const openWithTool = async () => {
    const view = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Raid marker' }))
    return view
  }

  it('puts the skull on the tapped mob alone, and changes no pull', async () => {
    const { container } = await openWithTool()
    const before = forcesRow(container).textContent
    fireEvent.click(blipsOf(container)[0])
    expect(blipsOf(container)[0].querySelector('[data-marker="8"]')).toBeTruthy()
    // One clone, not its pack: MDT stores a marker per clone.
    expect(markersOn(container)).toHaveLength(1)
    expect(forcesRow(container).textContent).toBe(before)
  })

  it('takes the marker off on a second tap', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(blipsOf(container)[0])
    expect(markersOn(container)).toHaveLength(0)
  })

  it('puts the marker picked in the palette', async () => {
    const { container } = await openWithTool()
    fireEvent.click(screen.getByRole('button', { name: 'Star' }))
    fireEvent.click(blipsOf(container)[0])
    expect(blipsOf(container)[0].querySelector('[data-marker="1"]')).toBeTruthy()
  })

  it('swaps one marker for another on a mob that already carries one', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(screen.getByRole('button', { name: 'Moon' }))
    fireEvent.click(blipsOf(container)[0])
    expect(blipsOf(container)[0].querySelector('[data-marker="5"]')).toBeTruthy()
    expect(markersOn(container)).toHaveLength(1)
  })

  it('takes off whatever marker is there under None', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    fireEvent.click(blipsOf(container)[0])
    expect(markersOn(container)).toHaveLength(0)
  })

  it('clears every marker, and Ctrl+Z brings them back', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(blipsOf(container)[1])
    fireEvent.click(screen.getByRole('button', { name: 'Clear all markers' }))
    expect(markersOn(container)).toHaveLength(0)
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(markersOn(container)).toHaveLength(2)
  })

  it('still holds a mob’s card on a right-click while the tool is up', async () => {
    const { container } = await openWithTool()
    fireEvent.contextMenu(blipsOf(container)[0])
    expect(screen.getByRole('button', { name: 'Stop holding this mob' })).toBeDefined()
    expect(markersOn(container)).toHaveLength(0)
  })

  it('adds packs to the pull again once the tool is dropped', async () => {
    const { container } = await openWithTool()
    fireEvent.keyDown(document, { key: 'Escape' })
    const before = forcesRow(container).textContent
    fireEvent.click(blipsOf(container)[0])
    expect(forcesRow(container).textContent).not.toBe(before)
    expect(markersOn(container)).toHaveLength(0)
  })

  it('shows no marker in the codex tab', async () => {
    const { container } = await openWithTool()
    fireEvent.click(blipsOf(container)[0])
    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    expect(markersOn(container)).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/routes/DungeonPage.test.tsx -t "Raid markers"`
Expected: FAIL. The page passes no markers to the map, and a tap adds the pack to the pull.

- [ ] **Step 3: Wire the tool**

In `src/routes/DungeonPage.tsx`:

1. In `handleCloneClick`, after `if (!entry) return`:

```ts
      // With the marker tool up, a tap marks the one clone tapped — MDT stores a marker per clone,
      // never per pack — and leaves the pulls alone. Tapping the marker already there takes it
      // off, and *None* takes off whatever is there.
      if (tool === 'marker') {
        const current = route.markers[cloneKey(ref.enemyIdx, ref.cloneIdx)]
        actions.setMarker(ref, chosenMarker === null || current === chosenMarker ? null : chosenMarker)
        return
      }
```

   and add `tool`, `chosenMarker` and `route.markers` to its dependency array. The branch sits
   below the codex branch's `return`, so it runs in route mode only, where the tool exists.
2. In the `<DungeonMap … />` props, after `objects={mode === 'route' ? route.objects : undefined}`:

```tsx
            markers={mode === 'route' ? route.markers : undefined}
```

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, the whole file, no console output.

- [ ] **Step 5: Typecheck and the whole suite**

Run: `npm run typecheck`, then `npm test`
Expected: no error; every test passes.

- [ ] **Step 6: Document it**

In `README.md`, section *Drawing on the map*, the paragraph's first sentence becomes "The toolbar
over the map carries six tools — *Select*, *Note*, *Arrow*, *Draw*, *Raid marker* and *Erase* —
and draws what MDT itself draws, so everything here survives a round trip through the game." Add a
paragraph after it:

```markdown
*Raid marker* puts one of the game's eight markers on a single mob, as MDT's own right-click menu
does. Pick a marker, then tap a mob to set it and tap again to take it off; *None* takes off
whatever is there, and *Clear all markers* takes off every one, which `Ctrl+Z` brings back. A marker is a
planning note: nothing marks the mob in game. Markers show for everyone in a session as they are
set, and a route imported from MDT shows the ones it carries.
```

- [ ] **Step 7: Commit**

```bash
git add src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx README.md
git commit -F <message file>
```

Subject: `Set raid markers on the map with the marker tool`. Body: a tap marks one clone and no
pull, because that is what MDT stores; the right-click still pins a card.

---

### Task 9: Two real browsers

**Files:**
- Create: `e2e/markers.spec.ts`
- Modify: `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: the fixture facts of Task 1 (the slug, the markers), the page of Task 8,
  `acceptInvitation`, `firstDungeonSlug`, `newParticipant`, `openSession` from `e2e/fixtures.ts`.

- [ ] **Step 1: Write the scenarios**

Create `e2e/markers.spec.ts`. `SLUG` and `MARKERS` are the fixture facts of
`src/lib/mdt/__fixtures__/README.md`:

```ts
// ABOUTME: Raid target markers between real browsers: read from a real MDT export, and set live.
// ABOUTME: Proves a marker reaches a peer, and leaves in a string the app reads back.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, firstDungeonSlug, newParticipant, openSession } from './fixtures'

/** The real export, and what `src/lib/mdt/__fixtures__/README.md` records it to carry. */
const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-markers.txt', 'utf8').trim()
const SLUG = '<slug>'
const MARKERS: Record<string, number> = {
  // copied from the README by hand, one entry per marker
}

const markersOn = (page: Page) => page.locator('[data-clone] [data-marker]')

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

test('a route imported from MDT shows its raid markers on the right mobs', async ({ page }) => {
  await importString(page, SLUG, EXPORT)
  for (const [key, marker] of Object.entries(MARKERS)) {
    await expect(page.locator(`[data-clone="${key}"] [data-marker="${marker}"]`)).toHaveCount(1)
  }
  await expect(markersOn(page)).toHaveCount(Object.keys(MARKERS).length)
})

test('a marker set in one browser reaches the other, and leaves in the MDT string', async ({ page, browser }) => {
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Marker')

  // `openSession` does not return the room code: the share link is where it appears.
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()

  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, slug, room, 'Watcher')

  await page.getByRole('button', { name: 'Raid marker', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()

  // The blip nearest the middle of the map, as `layout.spec.ts` picks one: the first in the
  // document sits under a neighbouring blip, which would take the click.
  const key = await page.evaluate(() => {
    const box = document.querySelector('[data-map-viewport]')!.getBoundingClientRect()
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    const distance = (el: Element) => {
      const r = el.getBoundingClientRect()
      return Math.hypot(r.left + r.width / 2 - centre.x, r.top + r.height / 2 - centre.y)
    }
    const [nearest] = [...document.querySelectorAll('[data-clone]')].sort((a, b) => distance(a) - distance(b))
    return nearest.getAttribute('data-clone')!
  })
  await page.locator(`[data-clone="${key}"]`).click()

  await expect(page.locator(`[data-clone="${key}"] [data-marker="1"]`)).toHaveCount(1)
  await expect(watcher.locator(`[data-clone="${key}"] [data-marker="1"]`)).toHaveCount(1)

  // The string the first browser copies carries it into a third browser, with no session at all.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, slug, exported)
  await expect(reader.locator(`[data-clone="${key}"] [data-marker="1"]`)).toHaveCount(1)
  await expect(markersOn(reader)).toHaveCount(1)

  await watcherContext.close()
  await readerContext.close()
})
```

- [ ] **Step 2: Watch each scenario fail**

Every e2e scenario is watched failing before it is trusted (testing skill, *The end-to-end suite*).
Temporarily replace `markers={mode === 'route' ? route.markers : undefined}` in
`src/routes/DungeonPage.tsx` with `markers={undefined}`, then:

Run: `npm run build`, then `npx playwright test e2e/markers.spec.ts > <scratchpad>/e2e-red.txt 2>&1`
Expected: both scenarios FAIL on a `[data-marker]` count of 0.

Restore the line, and check `git diff src/routes/DungeonPage.tsx` shows nothing.

- [ ] **Step 3: Watch them pass**

Run: `npm run build`, then `npx playwright test e2e/markers.spec.ts > <scratchpad>/e2e-green.txt 2>&1`
Expected: 2 passed. Read the whole output file: an unexpected line in it is a finding to report.

- [ ] **Step 4: Document the scenarios**

In `.claude/skills/testing/SKILL.md`:
- In the end-to-end row of the coverage table, before "— plus one smoke test", add: "; a route
  imported from a real MDT export showing its raid markers on the right mobs, and a marker set in
  one browser reaching a second one in the same session and leaving in the copied MDT string,
  which a third browser imports with the marker in place".
- In *The end-to-end suite*, add `e2e/markers.spec.ts` to the list of spec files that run, after
  `e2e/maps.spec.ts`.

- [ ] **Step 5: Commit**

```bash
git add e2e/markers.spec.ts .claude/skills/testing/SKILL.md
git commit -F <message file>
```

Subject: `Prove raid markers between real browsers`. Body: jsdom has no relay and no clipboard; only
real browsers show a marker reaching a peer and surviving the copied string.

---

## After the last task

- `npm test` pristine (`--reporter=verbose` read through), `npm run typecheck`, `npm run build`,
  `npm run test:e2e` with its output in a file, read through.
- A pull request against `main`, with `Closes #88` in its body.
- Damien imports in game a string exported after setting markers here, and checks MDT shows the
  same markers on the same mobs: the tests prove the serialisation, not the client's acceptance.
