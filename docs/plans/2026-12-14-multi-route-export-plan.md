# Exporting several routes as one MDT string — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a reader ticks several of their stored routes, across the dungeons of the page's season, and
copies one MDT string carrying them all, written as MDT's *Multiple Routes* export writes it.

**Architecture:**
- `routeBatch.ts` gains `encodeRoutes`, which wraps the routes' own decoded tables in MDT's
  `{ routeBatch = 1, routes = { … } }`, and `hasContent`, MDT's test of a route worth sharing.
- `routeStore.ts` gains `shareableRoutes(slug)`, which reads a dungeon's list through `loadRoutes`.
- A new `RouteExportDialog` lists those routes by dungeon, with checkboxes. `RoutePanel` opens it from
  a *Copy several…* button beside *Copy MDT string*, and writes the result to the clipboard.

**Tech Stack:** React 19, TypeScript, Vite, Vitest 4 (jsdom for components), Playwright (Chromium), the
hand-written CBOR codec in `src/lib/mdt/`.

**Spec:** `docs/plans/2026-12-14-multi-route-export-design.md`. Read it first: every decision below is
argued there, with the MDT file:line it rests on.

## Global Constraints

- Read `AGENTS.md`, `.claude/skills/mdt-pipeline/SKILL.md` and `.claude/skills/testing/SKILL.md` before
  starting.
- Every new code file starts with two `// ABOUTME: ` lines.
- Code, comments, commit messages and developer-facing strings are in English. Interface strings go
  through `src/lib/i18n/en.ts` and `fr.ts`, both in the same commit.
- TDD: write the test, watch it fail for the stated reason, then implement.
- No mocks. Component tests may stub `navigator.clipboard` (the only observable of a copy), as
  `RoutePanel.test.tsx` already does.
- Test output must be pristine: run with `--reporter=verbose` to see console output of passing tests.
- Commits:
  - imperative subject, no `feat:`/`fix:` prefix, a body saying why;
  - end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  - stage files by name, never `git add -u` or `-A`;
  - never `--no-verify`.
- On this machine:
  - prefix every `node`/`npm`/`npx` command with `export PATH="/c/Program Files/nodejs:$PATH";`;
  - `rm` is denied, so delete with `node -e "require('fs').unlinkSync('<path>')"`;
  - one action per Bash call;
  - a scratch Playwright file must be named `*.shots.ts`, never `*.spec.ts`, or `npm test` collects it.
- No `uid` and no `addonVersion` are added to exported routes (design, decision 4; #110).
- The export reads storage only from an event handler, never while rendering: `shareableRoutes` writes
  what a visit writes.

---

### Task 1: The codec — `hasContent` and `encodeRoutes`

**Files:**
- Modify: `src/lib/mdt/routeBatch.ts`
- Test: `src/lib/mdt/routeBatch.test.ts`

**Interfaces:**
- Consumes: `decodeMdtString`, `encodeMdtString` (`./string`); `LuaTable`, `LuaValue` (`./cbor`); the
  existing `BATCH_VERSION` and private `asTable` in `routeBatch.ts`.
- Produces:
  - `export function hasContent(table: LuaTable): boolean`
  - `export function encodeRoutes(mdts: string[]): string`

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/routeBatch.test.ts`:

1. Change the imports to:

```ts
import { encodeCbor, type LuaTable, type LuaValue } from './cbor'
import { MdtUserError } from './errors'
import { emptyRoute, luaToRoute, nextColor, routeToLua, type Route } from './route'
import { decodeRoutes, encodeRoutes, hasContent } from './routeBatch'
import { decodeMdtString, encodeMdtString } from './string'
import { dungeonList } from '../data'
```

2. Change the second ABOUTME line to:

```ts
// ABOUTME: Writing several routes into MDT's wrapper is proved against the same batch, byte for byte.
```

3. Append these blocks at the end of the file:

```ts
/** A route as the app writes it, of a dungeon the codex carries. */
const AOF = dungeonList.find((d) => d.slug === 'altar-of-fangs')!.mdtIndex
const appRoute = (over: Partial<Route> = {}): LuaTable => routeToLua({ ...emptyRoute('altar-of-fangs', AOF, 'Mine'), ...over })

describe('Writing several routes as MDT’s Multiple Routes export does', () => {
  runBatch('wraps MDT’s own routes into the very bytes MDT wrote', () => {
    // Each route alone, as storage holds one; `encodeRoutes` must hand back MDT's batch, wrapper and all.
    const strings = fixtureRoutes().map((table) => encodeMdtString(table))
    expect(cborOf(encodeRoutes(strings)).equals(cborOf(batch))).toBe(true)
  })

  runBatch('reads back through decodeRoutes as the routes it was given, in order', () => {
    const read = decodeRoutes(encodeRoutes(fixtureRoutes().map((table) => encodeMdtString(table))))
    expect(read.batch).toBe(true)
    expect(read.routes.map(({ name, slug, pulls }) => ({ name, slug, pulls }))).toEqual(BATCH_FACTS)
    expect(read.routes.map((r) => r.uid)).toEqual(decodeRoutes(batch).routes.map((r) => r.uid))
  })

  it('wraps routes this app wrote, which carry no uid', () => {
    const strings = ['Tuesday', 'Thursday'].map((name) => encodeMdtString(appRoute({ name })))
    const read = decodeRoutes(encodeRoutes(strings))
    expect(read.batch).toBe(true)
    expect(read.routes.map((r) => [r.name, r.uid])).toEqual([['Tuesday', undefined], ['Thursday', undefined]])
  })

  it('writes one route as the plain route string it already is', () => {
    const one = encodeMdtString(appRoute())
    expect(encodeRoutes([one])).toBe(one)
  })

  it('refuses to write no route at all', () => {
    expect(() => encodeRoutes([])).toThrow('at least one route')
  })
})

describe('hasContent, MDT’s test of a route worth sharing', () => {
  runBatch('holds for every route MDT’s export let through', () => {
    for (const table of fixtureRoutes()) expect(hasContent(table)).toBe(true)
  })

  it('fails a route whose one pull is empty and which draws nothing', () => {
    expect(hasContent(appRoute())).toBe(false)
  })

  it('holds for a route with an enemy in a pull', () => {
    expect(hasContent(appRoute({ pulls: [{ color: nextColor(0), clones: [{ enemyIdx: 1, cloneIdx: 1 }] }] }))).toBe(true)
  })

  it('fails a pull naming an enemy with no clone, as MDT’s next(clones) does', () => {
    const table = appRoute()
    const value = new Map(asTable(table.get('value'))!)
    value.set('pulls', new Map([[1, new Map<string | number, LuaValue>([[3, new Map()], ['color', 'ff3eff']])]]))
    table.set('value', value)
    expect(hasContent(table)).toBe(false)
  })

  it('holds for a route that only draws', () => {
    const stroke = {
      kind: 'stroke' as const,
      points: [{ x: 10, y: 10 }, { x: 20, y: 20 }],
      sublevel: 1,
      color: 'ff0000',
      size: 3,
      smooth: false,
      layer: 0,
      isArrow: false,
    }
    expect(hasContent(appRoute({ objects: [stroke] }))).toBe(true)
  })

  it('fails a route whose pulls are no table, drawings or not, as MDT does', () => {
    const table = appRoute()
    const value = new Map(asTable(table.get('value'))!)
    value.set('pulls', 'none')
    table.set('value', value)
    table.set('objects', new Map([[1, new Map([['n', true]])]]))
    expect(hasContent(table)).toBe(false)
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeBatch.test.ts`
Expected: FAIL. `encodeRoutes` and `hasContent` are not exported (`is not a function`). The 11
existing tests still pass.

- [ ] **Step 3: Implement**

In `src/lib/mdt/routeBatch.ts`:

1. Change the ABOUTME lines to:

```ts
// ABOUTME: Reads an MDT string that may carry several routes, as MDT's Modules/RouteBatch.lua writes
// ABOUTME: them, into one entry per route, and writes several routes into one such string.
```

2. The existing `import type { LuaTable, LuaValue } from './cbor'` already brings both types, so the
   imports stay as they are.

3. Append:

```ts
/**
 * Whether a route is worth sharing, as MDT's `hasContent` decides it (`Modules/RouteBatch.lua:32-40`):
 * a pull holding an enemy with at least one clone, or something drawn on the map. Read on the Lua
 * table, as MDT reads it, so that both answer alike. A route whose `pulls` is no table has nothing to
 * share, drawings or not (`RouteBatch.lua:33`).
 */
export function hasContent(table: LuaTable): boolean {
  const pulls = asTable(asTable(table.get('value'))?.get('pulls'))
  if (!pulls) return false
  for (const pull of pulls.values()) {
    const entries = asTable(pull)
    if (!entries) continue
    for (const [key, clones] of entries) {
      if (typeof key === 'number' && clones instanceof Map && clones.size > 0) return true
    }
  }
  const objects = asTable(table.get('objects'))
  return objects !== undefined && objects.size > 0
}

/**
 * One MDT string carrying every route given, as MDT's `ExportRouteString` writes it
 * (`Modules/RouteBatch.lua:146-154`). A single route is the plain route string it already is, "so it
 * still works everywhere a route string does". Two or more are wrapped as
 * `{ routeBatch = BATCH_VERSION, routes = { … } }`, each route as the table its own string carries,
 * never rebuilt. `routeBatch` is written first, then `routes`, which is the order of MDT's own batch
 * (`__fixtures__/real-export-batch.txt`). Nothing is added to a route: no `uid`, no `addonVersion` (see
 * `docs/plans/2026-12-14-multi-route-export-design.md`, decision 4).
 */
export function encodeRoutes(mdts: string[]): string {
  if (mdts.length === 0) throw new Error('encodeRoutes needs at least one route.')
  if (mdts.length === 1) return mdts[0]
  const routes: LuaTable = new Map(mdts.map((mdt, i) => [i + 1, decodeMdtString(mdt).table]))
  return encodeMdtString(
    new Map<string | number, LuaValue>([
      ['routeBatch', BATCH_VERSION],
      ['routes', routes],
    ]),
  )
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeBatch.test.ts --reporter=verbose`
Expected: PASS, every test, with no test skipped: the fixture is committed. If the byte test fails,
**stop and report**. Do not adjust the test: it compares against MDT's own bytes.

- [ ] **Step 5: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mdt/routeBatch.ts src/lib/mdt/routeBatch.test.ts
git commit -m "Write several routes into MDT's multi-route wrapper" -m "MDT's Multiple Routes export wraps two routes or more in { routeBatch = 1, routes = { ... } } and writes a lone route as a plain string. encodeRoutes does the same from the routes' own tables, and is proved against MDT's real batch byte for byte. hasContent is MDT's test of a route worth listing for that export." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The store — `shareableRoutes`

**Files:**
- Modify: `src/lib/mdt/routeStore.ts`
- Test: `src/lib/mdt/routeStore.test.ts`

**Interfaces:**
- Consumes: `hasContent(table: LuaTable): boolean` from Task 1; the existing `loadRoutes`,
  `readRouteString`, `luaToRoute`, `decodeMdtString` in and around `routeStore.ts`.
- Produces:

```ts
export interface ShareableRoute {
  id: string
  name: string
  /** How many pulls the route has, empty ones included, as the import list counts them. */
  pulls: number
  /** The route's stored MDT string. */
  mdt: string
}
export function shareableRoutes(slug: string): ShareableRoute[]
```

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/routeStore.test.ts`:

1. Add `shareableRoutes` to the import list from `./routeStore`, keeping the list alphabetical.
2. Add `nextColor` to the import from `./route`.
3. Change the first ABOUTME line to:

```ts
// ABOUTME: Tests the route list's storage: ids, free names, the index and its repair, the migration,
```

4. Change the second ABOUTME line to:

```ts
// ABOUTME: imports matched by uid, and the routes worth sharing. Real localStorage, under jsdom.
```

5. Append:

```ts
describe('shareableRoutes', () => {
  const firstPack = [...getLookup(SLUG)!.packs.values()][0]
  /** A route as the app stores it, with the dungeon's first pack in its one pull. */
  const pulled = (name: string) =>
    encodeMdtString(
      routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), pulls: [{ color: nextColor(0), clones: firstPack.members }] }),
    )
  const drawn = (name: string) =>
    encodeMdtString(
      routeToLua({
        ...emptyRoute(SLUG, MDT_INDEX, name),
        objects: [
          {
            kind: 'stroke',
            points: [{ x: 10, y: 10 }, { x: 20, y: 20 }],
            sublevel: 1,
            color: 'ff0000',
            size: 3,
            smooth: false,
            layer: 0,
            isArrow: false,
          },
        ],
      }),
    )

  it('lists the routes worth sharing in list order, each with its stored string', () => {
    writeRouteString(SLUG, 'zzzzzzzz', pulled('First'))
    writeRouteString(SLUG, 'aaaaaaaa', pulled('Second'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['zzzzzzzz', 'aaaaaaaa'] })
    expect(shareableRoutes(SLUG)).toEqual([
      { id: 'zzzzzzzz', name: 'First', pulls: 1, mdt: pulled('First') },
      { id: 'aaaaaaaa', name: 'Second', pulls: 1, mdt: pulled('Second') },
    ])
  })

  it('leaves out a route with nothing pulled and nothing drawn', () => {
    writeRouteString(SLUG, 'aaaaaaaa', routeNamed('Empty'))
    writeRouteString(SLUG, 'bbbbbbbb', pulled('Full'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa', 'bbbbbbbb'] })
    expect(shareableRoutes(SLUG).map((r) => r.name)).toEqual(['Full'])
  })

  it('keeps a route that only draws', () => {
    writeRouteString(SLUG, 'aaaaaaaa', drawn('Sketch'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa'] })
    expect(shareableRoutes(SLUG).map((r) => r.name)).toEqual(['Sketch'])
  })

  it('lists a route stored before the list existed, migrating it as a visit would', () => {
    localStorage.setItem(legacyKey(SLUG), pulled('Before the list'))
    const [route] = shareableRoutes(SLUG)
    expect(route).toMatchObject({ name: 'Before the list', pulls: 1 })
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    expect(readRouteString(SLUG, route.id)).toBe(route.mdt)
  })

  it('skips a key that does not decode', () => {
    writeRouteString(SLUG, 'aaaaaaaa', 'not an MDT string')
    writeRouteString(SLUG, 'bbbbbbbb', pulled('Readable'))
    writeIndex(SLUG, { current: 'bbbbbbbb', order: ['aaaaaaaa', 'bbbbbbbb'] })
    expect(shareableRoutes(SLUG).map((r) => r.name)).toEqual(['Readable'])
  })

  it('gives nothing, and writes nothing, for a dungeon with nothing stored', () => {
    expect(shareableRoutes(SLUG)).toEqual([])
    expect(localStorage.length).toBe(0)
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts`
Expected: FAIL with `shareableRoutes is not a function`, and only in the new block.

- [ ] **Step 3: Implement**

In `src/lib/mdt/routeStore.ts`:

1. Change the second ABOUTME line to:

```ts
// ABOUTME: current one, a repairing read, the old single-key migration, imports by uid, and the routes worth sharing.
```

2. Change the imports:

```ts
import { DEFAULT_ROUTE_NAME, luaToRoute } from './route'
import { hasContent, type CoveredRoute } from './routeBatch'
import { decodeMdtString, encodeMdtString } from './string'
```

3. Append at the end of the file:

```ts
/** A stored route worth sharing, as the export list shows it. */
export interface ShareableRoute {
  id: string
  name: string
  /** How many pulls the route has, empty ones included, as the import list counts them. */
  pulls: number
  /** The route's stored MDT string. */
  mdt: string
}

/**
 * The dungeon's routes worth sharing, in list order: those `hasContent` passes, as MDT's *Multiple
 * Routes* export lists them (`Modules/RouteBatch.lua:117-122`).
 *
 * Read through `loadRoutes`, so a route still under the key from before the list is migrated and
 * listed. A reader has one in every dungeon not opened since the list arrived, and leaving it out would
 * hide it from the export. That read writes what a visit writes, so call this from an event, never
 * while rendering. A fresh dungeon's route, kept in memory until its first edit, has no key and is not
 * listed. Neither is a key that does not decode, which `loadRoutes` already leaves out.
 */
export function shareableRoutes(slug: string): ShareableRoute[] {
  const routes: ShareableRoute[] = []
  for (const { id, name } of loadRoutes(slug).entries) {
    const mdt = readRouteString(slug, id)
    if (mdt === null) continue
    const table = decodeMdtString(mdt).table
    if (!hasContent(table)) continue
    routes.push({ id, name, pulls: luaToRoute(table).pulls.length, mdt })
  }
  return routes
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts --reporter=verbose`
Expected: PASS, every test of the file, with pristine output.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/routeStore.ts src/lib/mdt/routeStore.test.ts
git commit -m "List a dungeon's routes worth sharing" -m "The multi-route export lists what MDT's Multiple Routes export lists: routes holding an enemy in a pull or a drawing. It reads through loadRoutes, so the route each dungeon stored before the route list is listed too, instead of staying hidden until its dungeon is opened again." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The list — `RouteExportDialog` and its strings

**Files:**
- Create: `src/components/route/RouteExportDialog.tsx`
- Create: `src/components/route/RouteExportDialog.test.tsx`
- Modify: `src/lib/i18n/en.ts` (after the `routeImport.*` keys)
- Modify: `src/lib/i18n/fr.ts` (after the `routeImport.*` keys)

**Interfaces:**
- Consumes: `ShareableRoute` from Task 2 (`../../lib/mdt/routeStore`); `DialogFrame` (`./DialogFrame`,
  props `titleId`, `onDismiss`, `children`); `dungeonName(slug, locale)` (`../../lib/data`);
  `useI18n()` (`t`, `plural`, `locale`); the existing plural key `routeImport.pulls`.
- Produces:

```ts
export interface ExportGroup { slug: string; routes: ShareableRoute[] }
// default export:
function RouteExportDialog(props: {
  groups: ExportGroup[]
  startTicked: { slug: string; id: string } | null
  onCopy: (mdts: string[]) => void
  onCancel: () => void
}): JSX.Element
```

Translation keys `route.copySeveral`, `routeExport.title`, `routeExport.summary`, `routeExport.group`,
`routeExport.copy`, `routeExport.cancel`, `routeExport.none`, and the plural `routeExport.copied`
(`.one`, `.other`).

- [ ] **Step 1: Add the strings**

In `src/lib/i18n/en.ts`, directly after `'route.copy': 'Copy MDT string',`:

```ts
  'route.copySeveral': 'Copy several…',
```

In `src/lib/i18n/en.ts`, after the last `routeImport.*` key (`'routeImport.uncovered.other': …`):

```ts
  'routeExport.title': 'Copy several routes',
  'routeExport.summary': 'Tick the routes to put in one MDT string. MDT imports them all at once.',
  'routeExport.group': '{dungeon} ({n}/{total})',
  'routeExport.copy': 'Copy ({n})',
  'routeExport.cancel': 'Cancel',
  'routeExport.none': 'You have no route to share in this season yet: a route needs an enemy in a pull, or a drawing.',
  'routeExport.copied.one': '{n} route copied as an MDT string. Paste it into MDT in game (Import).',
  'routeExport.copied.other': '{n} routes copied as one MDT string. Paste it into MDT in game (Import).',
```

In `src/lib/i18n/fr.ts`, directly after `'route.copy': 'Copier la string MDT',`:

```ts
  'route.copySeveral': 'Copier plusieurs…',
```

In `src/lib/i18n/fr.ts`, after the last `routeImport.*` key:

```ts
  'routeExport.title': 'Copier plusieurs routes',
  'routeExport.summary': 'Coche les routes à mettre dans une seule string MDT. MDT les importe toutes d’un coup.',
  'routeExport.group': '{dungeon} ({n}/{total})',
  'routeExport.copy': 'Copier ({n})',
  'routeExport.cancel': 'Annuler',
  'routeExport.none': 'Tu n’as encore aucune route à partager pour cette saison : une route doit avoir un ennemi dans un pull, ou un dessin.',
  'routeExport.copied.one': '{n} route copiée en string MDT. Colle-la dans MDT en jeu (Import).',
  'routeExport.copied.other': '{n} routes copiées en une seule string MDT. Colle-la dans MDT en jeu (Import).',
```

Check where the `routeImport.uncovered.*` keys sit in `fr.ts` with `grep -n "routeImport.uncovered" src/lib/i18n/fr.ts`,
and insert after them.

- [ ] **Step 2: Write the failing tests**

Create `src/components/route/RouteExportDialog.test.tsx`:

```tsx
// ABOUTME: Tests the export list: routes grouped by dungeon, the open route ticked, a dungeon's checkbox
// ABOUTME: ticking or clearing its routes, and the ticked strings handed back in the list's order.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dungeonList } from '../../lib/data'
import { emptyRoute, routeToLua } from '../../lib/mdt/route'
import type { ShareableRoute } from '../../lib/mdt/routeStore'
import { encodeMdtString } from '../../lib/mdt/string'
import { renderEn, renderFr } from '../../test/render'
import RouteExportDialog, { type ExportGroup } from './RouteExportDialog'

afterEach(cleanup)

const indexOf = (slug: string) => dungeonList.find((d) => d.slug === slug)!.mdtIndex
/** A stored route as `shareableRoutes` hands it over; its string is a real one, passed through untouched. */
const stored = (slug: string, id: string, name: string, pulls: number): ShareableRoute => ({
  id,
  name,
  pulls,
  mdt: encodeMdtString(routeToLua(emptyRoute(slug, indexOf(slug), name))),
})

const groups: ExportGroup[] = [
  {
    slug: 'altar-of-fangs',
    routes: [stored('altar-of-fangs', 'a', 'Tuesday', 3), stored('altar-of-fangs', 'b', 'Thursday', 1)],
  },
  { slug: 'murder-row', routes: [stored('murder-row', 'c', 'Wednesday', 2)] },
]
const [tuesday, thursday] = groups[0].routes
const [wednesday] = groups[1].routes

const open = (over: Partial<React.ComponentProps<typeof RouteExportDialog>> = {}, render = renderEn) => {
  const onCopy = vi.fn()
  const onCancel = vi.fn()
  render(
    <RouteExportDialog
      groups={groups}
      startTicked={{ slug: 'altar-of-fangs', id: 'a' }}
      onCopy={onCopy}
      onCancel={onCancel}
      {...over}
    />,
  )
  return { onCopy, onCancel }
}
const box = (name: string | RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement

describe('The export list', () => {
  it('is a dialog named for what it does, with a summary', () => {
    open()
    expect(screen.getByRole('dialog', { name: 'Copy several routes' })).toBeDefined()
    expect(screen.getByText('Tick the routes to put in one MDT string. MDT imports them all at once.')).toBeDefined()
  })

  it('groups the routes by dungeon, in the order given, each counting its ticked routes', () => {
    open()
    expect(box('Altar of Fangs (1/2)')).toBeDefined()
    expect(box('Murder Row (0/1)')).toBeDefined()
    expect(box(/^Tuesday · 3 pulls$/)).toBeDefined()
    expect(box(/^Thursday · 1 pull$/)).toBeDefined()
  })

  it('starts with the open route ticked, counted on Copy, which has the focus', () => {
    open()
    expect(box(/^Tuesday/).checked).toBe(true)
    expect(box(/^Thursday/).checked).toBe(false)
    expect(box(/^Wednesday/).checked).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy (1)' }))
  })

  it('starts with nothing ticked when no route is the reader’s own, Copy disabled and the focus on Cancel', () => {
    open({ startTicked: null })
    expect(box(/^Tuesday/).checked).toBe(false)
    expect((screen.getByRole('button', { name: 'Copy (0)' }) as HTMLButtonElement).disabled).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('ignores a route to start ticked that the list does not show', () => {
    open({ startTicked: { slug: 'altar-of-fangs', id: 'gone' } })
    expect(screen.getByRole('button', { name: 'Copy (0)' })).toBeDefined()
  })

  it('ticks every route of a dungeon from its checkbox, then clears them all', () => {
    open()
    fireEvent.click(box('Altar of Fangs (1/2)'))
    expect(box('Altar of Fangs (2/2)').checked).toBe(true)
    expect(box(/^Thursday/).checked).toBe(true)
    fireEvent.click(box('Altar of Fangs (2/2)'))
    expect(box('Altar of Fangs (0/2)').checked).toBe(false)
    expect(box(/^Tuesday/).checked).toBe(false)
  })

  it('hands back the ticked strings in the list’s order, whatever order they were ticked in', () => {
    const { onCopy } = open()
    fireEvent.click(box(/^Wednesday/))
    fireEvent.click(box(/^Thursday/))
    fireEvent.click(screen.getByRole('button', { name: 'Copy (3)' }))
    expect(onCopy).toHaveBeenCalledWith([tuesday.mdt, thursday.mdt, wednesday.mdt])
  })

  it('says so when there is nothing to share, and offers only Cancel', () => {
    const { onCancel } = open({ groups: [], startTicked: null })
    expect(
      screen.getByText('You have no route to share in this season yet: a route needs an enemy in a pull, or a drawing.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: /^Copy/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('cancels on Escape without copying', () => {
    const { onCopy, onCancel } = open()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onCopy).not.toHaveBeenCalled()
  })

  it('speaks French to a French reader', () => {
    open({}, renderFr)
    expect(screen.getByRole('dialog', { name: 'Copier plusieurs routes' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Copier (1)' })).toBeDefined()
    expect(box(/^Tuesday · 3 pulls$/)).toBeDefined()
  })
})
```

- [ ] **Step 3: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteExportDialog.test.tsx`
Expected: FAIL, because `./RouteExportDialog` cannot be resolved.

- [ ] **Step 4: Implement the component**

Create `src/components/route/RouteExportDialog.tsx`:

```tsx
// ABOUTME: The list a reader picks their routes from, to copy them as one MDT string: grouped by dungeon,
// ABOUTME: a checkbox for each route and one for each dungeon, as MDT's Multiple Routes export.

import { useEffect, useId, useRef, useState } from 'react'
import { dungeonName } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import type { ShareableRoute } from '../../lib/mdt/routeStore'
import DialogFrame from './DialogFrame'

/** A dungeon's routes worth sharing, as the list shows them. */
export interface ExportGroup {
  slug: string
  routes: ShareableRoute[]
}

interface Props {
  /** The season's dungeons holding a route worth sharing, in the season's order. */
  groups: ExportGroup[]
  /** The route to start ticked, the reader's own open route; null for none. */
  startTicked: { slug: string; id: string } | null
  /** The ticked routes' strings, in the list's order. */
  onCopy: (mdts: string[]) => void
  onCancel: () => void
}

const keyOf = (slug: string, id: string) => `${slug}:${id}`

/**
 * MDT's *Multiple Routes* export (`Modules/RouteBatch.lua:449-513`), without its search box: a checkbox
 * for each route, with its pull count, and one for each dungeon, which ticks or clears all its routes
 * and says how many are ticked (`RouteBatch.lua:384-397`, `421-431`). The open route starts ticked
 * (`RouteBatch.lua:459-467`). Nothing is copied before *Copy*.
 */
export default function RouteExportDialog({ groups, startTicked, onCopy, onCancel }: Props) {
  const { t, plural, locale } = useI18n()
  const titleId = useId()
  const copyRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [ticked, setTicked] = useState<Set<string>>(() => {
    if (!startTicked) return new Set()
    const start = keyOf(startTicked.slug, startTicked.id)
    const listed = groups.some((g) => g.routes.some((r) => keyOf(g.slug, r.id) === start))
    return new Set(listed ? [start] : [])
  })

  const picked = groups.flatMap((g) => g.routes.filter((r) => ticked.has(keyOf(g.slug, r.id))).map((r) => r.mdt))

  // Focus is placed once, when the list opens, as the import list places it: on Copy when a route
  // starts ticked, else on the way out. Ticking afterwards must not move it.
  useEffect(() => {
    ;(picked.length ? copyRef : cancelRef).current?.focus()
  }, [])

  const setAll = (keys: string[], on: boolean) =>
    setTicked((current) => {
      const next = new Set(current)
      for (const key of keys) {
        if (on) next.add(key)
        else next.delete(key)
      }
      return next
    })

  return (
    <DialogFrame titleId={titleId} onDismiss={onCancel}>
      <h2 id={titleId} className="text-sm font-semibold text-gold-400">
        {t('routeExport.title')}
      </h2>
      <p className="mt-2 text-xs text-ink-300">
        {groups.length ? t('routeExport.summary') : t('routeExport.none')}
      </p>

      {groups.length > 0 && (
        <div className="thin-scroll mt-3 max-h-[50vh] space-y-3 overflow-y-auto">
          {groups.map((group) => {
            const keys = group.routes.map((r) => keyOf(group.slug, r.id))
            const count = keys.filter((key) => ticked.has(key)).length
            const all = count === keys.length
            return (
              <section key={group.slug}>
                <label className="flex items-center gap-2 text-[10px] font-bold tracking-widest text-ink-400">
                  <input type="checkbox" checked={all} onChange={() => setAll(keys, !all)} />
                  {t('routeExport.group', { dungeon: dungeonName(group.slug, locale), n: count, total: keys.length })}
                </label>
                <ul className="mt-1 space-y-1 pl-5">
                  {group.routes.map((route, i) => (
                    <li key={route.id} className="text-xs text-ink-200">
                      <label className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ticked.has(keys[i])}
                          onChange={() => setAll([keys[i]], !ticked.has(keys[i]))}
                        />
                        <span className="truncate">
                          {route.name}
                          <span className="text-ink-500"> · {plural('routeImport.pulls', route.pulls)}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        {groups.length > 0 && (
          <button
            ref={copyRef}
            onClick={() => onCopy(picked)}
            disabled={picked.length === 0}
            className="flex-1 rounded border border-gold-500/60 bg-gold-500/10 px-2 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20 disabled:opacity-40"
          >
            {t('routeExport.copy', { n: picked.length })}
          </button>
        )}
        <button
          ref={cancelRef}
          onClick={onCancel}
          className="rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-400 hover:border-ink-600 hover:text-ink-200"
        >
          {t('routeExport.cancel')}
        </button>
      </div>
    </DialogFrame>
  )
}
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteExportDialog.test.tsx --reporter=verbose`
Expected: PASS, every test, with no React warning in the output.

If the accessible name of a route's checkbox does not read `Tuesday · 3 pulls` exactly (the
`<span>` nesting can add or drop a space), print it with `screen.debug()`. Then fix the markup, not the
test's expectation, so that the name stays `<name> · <n> pulls`.

- [ ] **Step 6: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0. `fr.ts` is typed as a `Dictionary`, so a key missing from it fails here.

- [ ] **Step 7: Commit**

```bash
git add src/components/route/RouteExportDialog.tsx src/components/route/RouteExportDialog.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -m "Add the list several routes are picked from to copy them as one string" -m "MDT's Multiple Routes export lists the season's routes by dungeon, with a checkbox for each route and each dungeon, the open route ticked. This list does the same without MDT's search box, and hands the ticked routes' strings back in the list's order." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The panel — *Copy several…*

**Files:**
- Modify: `src/components/route/RoutePanel.tsx`
- Test: `src/components/route/RoutePanel.test.tsx`

**Interfaces:**
- Consumes:
  - `encodeRoutes(mdts: string[]): string` (Task 1);
  - `shareableRoutes(slug: string): ShareableRoute[]` (Task 2);
  - `RouteExportDialog` and `ExportGroup` (Task 3);
  - `seasonOf(slug)` from `../../lib/seasons`, returning `Season | undefined` with `dungeons: string[]`;
  - the panel's existing `setMessage`, `errorText`, `collab`, `routeList`, `slug`, `t` and `plural`.
- Produces: the *Copy several…* button (accessible name `Copy several…`) and the dialog wired to the
  clipboard. Nothing later tasks import.

- [ ] **Step 1: Write the failing tests**

In `src/components/route/RoutePanel.test.tsx`:

1. Add `beforeAll` to the `vitest` import.
2. Add `readRouteString` to the import from `../../lib/mdt/routeStore`, which becomes
   `import { readRouteString, writeIndex, writeRouteString } from '../../lib/mdt/routeStore'`.
3. Add `import { decodeRoutes } from '../../lib/mdt/routeBatch'`.
4. Append, after the `Export` describe block:

```tsx
describe('Copying several routes', () => {
  const OTHER = 'murder-row'
  const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
  beforeAll(() => loadDungeon(OTHER, 'en'))

  /** A route as the app stores it, with a pack of its dungeon in its one pull, so it is worth sharing. */
  const storedRoute = (slug: string, mdtIndex: number, name: string) => {
    const pack = [...getLookup(slug)!.packs.values()][0]
    return encodeMdtString(
      routeToLua({ ...emptyRoute(slug, mdtIndex, name), pulls: [{ color: nextColor(0), clones: pack.members }] }),
    )
  }
  /** Records what the panel put on the clipboard, which is the only observable of a copy. */
  const clipboard = () => {
    const written: string[] = []
    vi.stubGlobal('navigator', { clipboard: { writeText: async (s: string) => void written.push(s) } })
    return written
  }
  const mine: RouteList = { entries: [{ id: 'aaaaaaaa', name: 'Mine' }], current: 'aaaaaaaa', locked: false }
  const dialog = () => screen.getByRole('dialog', { name: 'Copy several routes' })
  const box = (name: RegExp) => within(dialog()).getByRole('checkbox', { name }) as HTMLInputElement

  beforeEach(() => {
    localStorage.clear()
    writeRouteString(SLUG, 'aaaaaaaa', storedRoute(SLUG, MDT_INDEX, 'Mine'))
    writeRouteString(SLUG, 'bbbbbbbb', encodeMdtString(routeToLua(emptyRoute(SLUG, MDT_INDEX, 'Untouched'))))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa', 'bbbbbbbb'] })
    writeRouteString(OTHER, 'cccccccc', storedRoute(OTHER, OTHER_INDEX, 'Theirs'))
    writeIndex(OTHER, { current: 'cccccccc', order: ['cccccccc'] })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('lists the season’s routes worth sharing from storage, the open one ticked', () => {
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    expect(box(/^Mine ·/).checked).toBe(true)
    expect(box(/^Theirs ·/).checked).toBe(false)
    expect(within(dialog()).queryByRole('checkbox', { name: /^Untouched/ })).toBeNull()
    expect(box(/^Murder Row \(0\/1\)$/)).toBeDefined()
  })

  it('copies the ticked routes as one string the import reads back, and says so', async () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(box(/^Theirs ·/))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (2)' }))
    await screen.findByText('2 routes copied as one MDT string. Paste it into MDT in game (Import).')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(written).toHaveLength(1)
    const read = decodeRoutes(written[0])
    expect(read.batch).toBe(true)
    expect(read.routes.map((r) => [r.slug, r.name])).toEqual([
      [SLUG, 'Mine'],
      [OTHER, 'Theirs'],
    ])
  })

  it('copies a lone route as its plain stored string, with the single copy’s message', async () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await screen.findByText(/MDT string copied/)
    expect(written).toEqual([readRouteString(SLUG, 'aaaaaaaa')])
  })

  it('starts a guest with nothing ticked: the route on screen is the room’s', () => {
    const guest: CollabState = { ...offline, status: 'connected', room: 'ABC123', peers: peersOf(2), synced: true, mode: 'guest' }
    mount({ routeList: { ...mine, locked: true }, collab: guest })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    expect(box(/^Mine ·/).checked).toBe(false)
    expect((within(dialog()).getByRole('button', { name: 'Copy (0)' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('closes on Cancel, copying nothing', () => {
    const written = clipboard()
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(written).toEqual([])
  })

  it('reports a refused clipboard write', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: async () => {
          throw new Error('denied')
        },
      },
    })
    mount({ routeList: mine })
    fireEvent.click(screen.getByRole('button', { name: 'Copy several…' }))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Copy (1)' }))
    await screen.findByText('denied')
  })
})
```

`nextColor`, `emptyRoute`, `routeToLua`, `getLookup`, `dungeonList`, `loadDungeon`, `encodeMdtString`,
`within`, `peersOf`, `offline` and `mount` are already imported or defined in the file. Check each with
a grep before adding a duplicate import.

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx -t "Copying several routes"`
Expected: FAIL, because no button named `Copy several…` exists.

- [ ] **Step 3: Implement**

In `src/components/route/RoutePanel.tsx`:

1. Imports. Replace

```ts
import { decodeRoutes, type IncomingRoutes } from '../../lib/mdt/routeBatch'
import { findStoredMatch, type ImportOutcome, type ImportPick } from '../../lib/mdt/routeStore'
```

with

```ts
import { decodeRoutes, encodeRoutes, type IncomingRoutes } from '../../lib/mdt/routeBatch'
import { findStoredMatch, shareableRoutes, type ImportOutcome, type ImportPick } from '../../lib/mdt/routeStore'
import { seasonOf } from '../../lib/seasons'
```

and add, after `import RouteImportDialog, { type ImportRow } from './RouteImportDialog'`:

```ts
import RouteExportDialog, { type ExportGroup } from './RouteExportDialog'
```

2. State. After the `pasted` state, add:

```ts
  /** The routes worth sharing of this dungeon's season, while the export list is open. */
  const [exportGroups, setExportGroups] = useState<ExportGroup[] | null>(null)
```

3. Handlers. After `handleExport`, add:

```ts
  /**
   * The export list, opened on the routes worth sharing of every dungeon of this one's season, as MDT's
   * *Multiple Routes* export lists the season selected in MDT (`Modules/RouteBatch.lua:454`). Read on the
   * click, never while rendering: `shareableRoutes` migrates what a visit would.
   */
  const openExport = () => {
    const slugs = seasonOf(slug)?.dungeons ?? [slug]
    setExportGroups(slugs.map((s) => ({ slug: s, routes: shareableRoutes(s) })).filter((g) => g.routes.length > 0))
  }

  /** The ticked routes as one MDT string on the clipboard: a lone route as its own string (`encodeRoutes`). */
  const handleExportSeveral = async (mdts: string[]) => {
    setExportGroups(null)
    try {
      await navigator.clipboard.writeText(encodeRoutes(mdts))
      setMessage({
        kind: 'ok',
        text: mdts.length === 1 ? t('route.copied') : plural('routeExport.copied', mdts.length),
      })
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }
```

4. The dialog. Directly after the `{importOffer && ( <RouteImportDialog … /> )}` block, add:

```tsx
      {exportGroups && (
        <RouteExportDialog
          groups={exportGroups}
          // A guest's screen shows the room's route, which is none of theirs. A host's room route is
          // saved to their own current key.
          startTicked={collab.mode === 'guest' ? null : { slug, id: routeList.current }}
          onCopy={handleExportSeveral}
          onCancel={() => setExportGroups(null)}
        />
      )}
```

5. The button. In the row holding *Copy MDT string*, directly after that button's closing `</button>`,
   add:

```tsx
          <button
            onClick={openExport}
            className="flex-1 rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
          >
            {t('route.copySeveral')}
          </button>
```

6. Change the file's first ABOUTME line to
   `// ABOUTME: The route side panel: forces, pull list and briefings, MDT import/export of one or several routes, sharing.`
   Keep it on one line, as now.

- [ ] **Step 4: Run the panel's tests and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx --reporter=verbose`
Expected: PASS, the whole file. The new block passes, and every existing test still passes: none of them
clicks a button whose name the new one could now also match. If an existing `getByText('Copy MDT string')`
or `getByRole('button', { name: /copy/i })` now matches two elements, make that query exact, and
report it: it means an existing locator was looser than its intent.

- [ ] **Step 5: Run the other suites that mount the panel**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, with pristine output.

- [ ] **Step 6: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx
git commit -m "Copy several routes as one MDT string from the route panel" -m "MDT puts its Multiple Routes export beside the single one. Copy several... opens the list on the routes worth sharing of the page's season and copies the ticked ones as one string MDT imports. A guest starts with nothing ticked, since the route on their screen is the room's." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: End to end — `e2e/batch-export.spec.ts`, and the button's row at a phone's width

**Files:**
- Create: `e2e/batch-export.spec.ts`

**Interfaces:**
- Consumes: the app as built; `newParticipant(browser)` from `./fixtures`; the real batch fixture
  `src/lib/mdt/__fixtures__/real-export-batch.txt`, whose 8 routes are in Murder Row (1–4), Den of
  Nalorakk (5–6) and The Blinding Vale (7–8), all in season `midnight-2`.
- Produces: nothing imported elsewhere.

- [ ] **Step 1: Write the scenarios**

Create `e2e/batch-export.spec.ts`:

```ts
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
    const row = (await button.boundingBox())!
    expect(row.x + row.width).toBeLessThanOrEqual(375)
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
```

- [ ] **Step 2: Watch it fail without the feature**

Prove the scenarios can fail. Playwright's `webServer` runs `npm run build && npm run preview:e2e`
itself (`playwright.config.ts`), so a source edit reaches the run with no other step.

1. Wrap the *Copy several…* `<button>` in `RoutePanel.tsx` in `{false && ( … )}`. Task 4 committed
   that file, so this is the only change in it.
2. Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/batch-export.spec.ts`
   Expected: 2 failed, each waiting for the button named `Copy several…`.
3. Restore the file with `git checkout -- src/components/route/RoutePanel.tsx`. That discards only the
   edit of step 1. Then run `git status --short` and check that `RoutePanel.tsx` is no longer listed.

- [ ] **Step 3: Run the scenarios on the feature**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/batch-export.spec.ts`
Expected: 2 passed. Playwright starts the relay and builds and serves the app itself.

- [ ] **Step 4: Look at the button's row**

Run `npm run build`, then start the preview server in the background with
`npm run preview:e2e > /dev/null 2>&1 &`. It serves on port 4173, under `/keystone-codex/`. Then
take two screenshots into the scratchpad:

```bash
npx playwright screenshot --viewport-size "375,812" --wait-for-timeout 3000 "http://localhost:4173/keystone-codex/#/d/murder-row/route" C:/Users/damien/AppData/Local/Temp/claude/s/140388549737/scratchpad/route-375.png
npx playwright screenshot --viewport-size "1280,720" --wait-for-timeout 3000 "http://localhost:4173/keystone-codex/#/d/murder-row/route" C:/Users/damien/AppData/Local/Temp/claude/s/140388549737/scratchpad/route-1280.png
```

Check the flags with `npx playwright screenshot --help` first. Read both images. The four buttons
should sit in their row without overflowing the card, wrapping inside a button at most. If a label is
cut or the row overflows, add `flex-wrap` to the row's class in `RoutePanel.tsx`, re-run Tasks 4 and 5,
and amend nothing: commit the fix on its own. Stop the server by port afterwards:
`powershell -NoProfile -Command "Stop-Process -Id (Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue).OwningProcess -Force"`.

- [ ] **Step 5: Commit**

```bash
git add e2e/batch-export.spec.ts
git commit -m "Prove the multi-route export end to end" -m "Routes ticked across two dungeons of a real MDT batch leave as one string that a second browser's import list reads as exactly those routes, and the list fits a phone and copies by touch." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Docs

**Files:**
- Modify: `README.md` (the *Routes* list)
- Modify: `.claude/skills/mdt-pipeline/SKILL.md` ("Two formats read, one written" and §3 Tests)
- Modify: `.claude/skills/testing/SKILL.md` (coverage table, fixture table, end-to-end file list)
- Modify: `src/lib/mdt/__fixtures__/README.md` (the batch paragraph)

- [ ] **Step 1: README**

In `README.md`, replace the bullet `- copy an MDT string that reimports in game.` with:

```markdown
- copy an MDT string that reimports in game, for the route open, or with *Copy several…* for
  several of your routes at once, ticked across the dungeons of the page's season: one string,
  written as MDT's *Multiple Routes* export writes it, which MDT imports through its own list.
  Only routes with an enemy in a pull or a drawing are listed, as in MDT.
```

- [ ] **Step 2: mdt-pipeline skill**

In `.claude/skills/mdt-pipeline/SKILL.md`, in the paragraph that starts "A string can also be MDT's
**multi-route wrapper**", replace its last sentence ("The app itself still writes one route per
string.") with:

```markdown
`encodeRoutes` writes it too, for the route panel's *Copy several…*: one route as its own string, two
or more wrapped around the tables their stored strings carry, with nothing added (no `uid`, no
`addonVersion`; #110). `routeBatch.test.ts` proves the wrapper against `real-export-batch.txt` byte for
byte.
```

In §3, change the batch bullet to:

```markdown
- a **batch actually exported from the game**, `__fixtures__/real-export-batch.txt` — MDT's
  multi-route wrapper, read by [routeBatch.test.ts](../../../src/lib/mdt/routeBatch.test.ts) and
  written back by `encodeRoutes` to the same bytes.
```

- [ ] **Step 3: testing skill**

In `.claude/skills/testing/SKILL.md`:

1. In the Integration row, add `RouteExportDialog` after `RouteImportDialog`.
2. In the fixture table's `real-export-batch.txt` row:
   - change "Feeds" to `` `routeBatch.ts`, `e2e/batch.spec.ts`, `e2e/batch-export.spec.ts` ``;
   - change "Why real" to `MDT's multi-route wrapper, the only proof each route's bytes are the ones MDT wrote, and the only proof the wrapper `encodeRoutes` writes is MDT's`.
3. In the End-to-end row, directly after "…and imported by touch on a phone", add:

```markdown
; routes of that batch ticked across two dungeons and copied as one string, which a second browser's import list reads as exactly those routes, and the export list fitting a phone and copying by touch
```

4. In "The end-to-end suite", add `` `e2e/batch-export.spec.ts`, `` after `` `e2e/batch.spec.ts`, ``.

- [ ] **Step 4: Fixtures README**

In `src/lib/mdt/__fixtures__/README.md`, change the sentence ending "It is the fixture behind
`routeBatch.test.ts` and `e2e/batch.spec.ts`." to:

```markdown
It is the fixture behind `routeBatch.test.ts`, `e2e/batch.spec.ts` and `e2e/batch-export.spec.ts`,
and the proof that `encodeRoutes` writes MDT's wrapper: its eight routes, each encoded alone, wrap back
into these very bytes.
```

- [ ] **Step 5: Commit**

```bash
git add README.md .claude/skills/mdt-pipeline/SKILL.md .claude/skills/testing/SKILL.md src/lib/mdt/__fixtures__/README.md
git commit -m "Document exporting several routes as one MDT string" -m "The README says what a reader can do, and the skills and the fixture's notes say what proves the wrapper is MDT's, so the next change to the codec knows which test to keep green." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Final verification (the controller runs it, not a task)

1. `npm test -- --reporter=verbose`: every file passes, the output is pristine, and no fixture test is
   skipped.
2. `npm run typecheck`: exit 0.
3. `npm run build`: exit 0.
4. `npm run test:e2e`: every scenario passes, the new ones included. Record the relay's known
   intermittent line if it shows (testing skill).
5. Tell Damien that the in-game import of a copied batch is the one check left. It is the
   `mdt-pipeline` checklist's item 4, and only he can run it.
