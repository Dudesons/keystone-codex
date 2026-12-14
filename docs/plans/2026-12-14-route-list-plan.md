# Several routes per dungeon — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a reader keeps several routes per dungeon — create, rename, duplicate, switch, delete — saved
across reloads, with today's single saved route migrated into the list, and sessions that never
touch a guest's own routes.

**Architecture:** a new `src/lib/mdt/routeStore.ts` holds the storage as plain functions over
`localStorage` (one key per route, an index, a self-repairing read, the migration). `useRouteDoc`
keeps the list beside its Y.js document, opens and saves the current route through the store,
saves nothing during a guest's session, and offers list actions. A new `RouteSwitcher` beside the
route's name shows the list; `RoutePanel` wires it, routes imports to the list outside a session,
and offers a guest *Keep a copy*.

**Tech stack:** React 19, TypeScript, Y.js, Vitest 4 (jsdom), Testing Library, Playwright.

**Spec:** `docs/plans/2026-12-14-route-list-design.md`. Read it first: every decision below argues
from it, and it cites MDT's code for each behaviour copied.

## Global constraints

- Code, comments, test names and commit messages in English. Every new file starts with two
  `// ABOUTME: ` lines.
- Every UI string goes in both `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts` (French uses *tu*).
  `DEFAULT_ROUTE_NAME` (`'New route'`, `src/lib/mdt/route.ts:244`) is data, never translated.
- **Do not touch** `useRouteDoc.ts`'s `actions` object, the object helpers, `withAdopted`, the
  undo manager, `ObjectToolbar.tsx`, `ObjectLayer.tsx` or `DungeonPage.tsx`'s `onMoveObject`: a
  parallel session (#92) is changing them, and its merge must stay trivial.
- No mocks. Tests use jsdom's real `localStorage`. `RoutePanel` tests pass recorders in place of
  the actions, as `.claude/skills/testing/SKILL.md` allows.
- TDD: write the test, watch it fail for the right reason, then write the code.
- `npm test` output must be pristine: run with `--reporter=verbose` to see console output.
- Shell on this machine: `rm` is denied; prefix node commands with
  `export PATH="/c/Program Files/nodejs:$PATH";`. Run one file with
  `npx vitest run --project app <file>`.
- Git: identity is already set locally; stage files by name; never `--no-verify`. Commit subjects
  are imperative with no `feat:` prefix; the body says why. End every message with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Room codes in `useRouteDoc.test.tsx` must be unique across `describe` blocks (see the
  `SilentSocket` comment at the top of that file): grep before using one.

---

### Task 1: The route store — ids, names, the index and its repair

**Files:**
- Create: `src/lib/mdt/routeStore.ts`
- Test: `src/lib/mdt/routeStore.test.ts`

**Interfaces:**
- Produces, for Tasks 2–4:
  - `indexKey(slug: string): string`, `routeKey(slug: string, id: string): string`
  - `interface RouteEntry { id: string; name: string }`
  - `interface RouteIndex { current: string; order: string[] }`
  - `interface StoredRoutes { current: string; entries: RouteEntry[] }`
  - `newRouteId(taken: Iterable<string>, draw?: () => string): string`
  - `uniqueName(name: string, taken: Iterable<string>): string`
  - `routeName(mdt: string): string | null`
  - `retitle(mdt: string, name: string): string`
  - `readRouteString(slug, id): string | null`, `writeRouteString(slug, id, mdt): void`,
    `deleteRouteString(slug, id): void`, `writeIndex(slug, index: RouteIndex): void`
  - `loadRoutes(slug: string): StoredRoutes`
  - `saveRoute(slug: string, id: string, mdt: string): void`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/mdt/routeStore.test.ts`:

```ts
// ABOUTME: Tests the route list's storage: ids, free names, the index and its repair, and the
// ABOUTME: migration from the single key each dungeon had before. Real localStorage, under jsdom.

// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { loadDungeon } from '../codex'
import { getLookup } from '../data'
import { emptyRoute, routeToLua } from './route'
import { decodeMdtString, encodeMdtString } from './string'
import {
  indexKey,
  loadRoutes,
  newRouteId,
  readRouteString,
  retitle,
  routeKey,
  saveRoute,
  uniqueName,
  writeIndex,
  writeRouteString,
} from './routeStore'

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: MDT_INDEX is read while the file is collected.
await loadDungeon(SLUG, 'en')
const MDT_INDEX = getLookup(SLUG)!.dungeon.mdtIndex

/** A route as the app stores it, an MDT string, under the name given. */
const routeNamed = (name: string) => encodeMdtString(routeToLua(emptyRoute(SLUG, MDT_INDEX, name)))

/** The index as storage holds it, parsed, or null. */
const indexNow = () => JSON.parse(localStorage.getItem(indexKey(SLUG)) ?? 'null')

beforeEach(() => localStorage.clear())

describe('newRouteId', () => {
  it('draws eight lowercase letters and digits', () => {
    for (let i = 0; i < 100; i++) expect(newRouteId([])).toMatch(/^[a-z0-9]{8}$/)
  })

  it('draws again when the id is taken', () => {
    const draws = ['aaaaaaaa', 'bbbbbbbb']
    expect(newRouteId(['aaaaaaaa'], () => draws.shift()!)).toBe('bbbbbbbb')
  })
})

describe('uniqueName', () => {
  it('keeps a name no route has', () => {
    expect(uniqueName('Week 5', ['Week 4'])).toBe('Week 5')
  })

  it('adds 2 to a name already taken, as MDT does', () => {
    expect(uniqueName('Week 5', ['Week 5'])).toBe('Week 5 2')
  })

  it('goes on to the first number free', () => {
    expect(uniqueName('Week 5', ['Week 5', 'Week 5 2', 'Week 5 3'])).toBe('Week 5 4')
  })

  it('counts only a name taken exactly', () => {
    expect(uniqueName('Week', ['Week 2'])).toBe('Week')
  })
})

describe('retitle', () => {
  it('renames a stored route and leaves the rest of it as it was', () => {
    const before = decodeMdtString(routeNamed('Before')).table
    const after = decodeMdtString(retitle(routeNamed('Before'), 'After')).table
    expect(after.get('text')).toBe('After')
    expect(after.get('value')).toEqual(before.get('value'))
  })
})

describe('Reading the list', () => {
  it('gives a dungeon with nothing stored one empty route, and writes nothing', () => {
    const list = loadRoutes(SLUG)
    expect(list.entries).toEqual([{ id: list.current, name: 'New route' }])
    expect(localStorage.length).toBe(0)
  })

  it('lists the routes in the index’s order and opens on its current one', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeRouteString(SLUG, 'second00', routeNamed('Second'))
    writeIndex(SLUG, { current: 'second00', order: ['second00', 'first000'] })
    const list = loadRoutes(SLUG)
    expect(list.entries.map((e) => e.name)).toEqual(['Second', 'First'])
    expect(list.current).toBe('second00')
  })

  it('lists a route the index does not name, after those it does, and writes that down', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeRouteString(SLUG, 'orphan00', routeNamed('Orphan'))
    writeIndex(SLUG, { current: 'first000', order: ['first000'] })
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['First', 'Orphan'])
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000', 'orphan00'] })
  })

  it('drops an id whose route is gone', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeIndex(SLUG, { current: 'first000', order: ['gone0000', 'first000'] })
    expect(loadRoutes(SLUG).entries.map((e) => e.id)).toEqual(['first000'])
  })

  it('leaves a route that does not decode out of the list, and in storage', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeRouteString(SLUG, 'broken00', 'corrupted content')
    expect(loadRoutes(SLUG).entries.map((e) => e.id)).toEqual(['first000'])
    expect(localStorage.getItem(routeKey(SLUG, 'broken00'))).toBe('corrupted content')
  })

  it('opens the first route when the current one is gone', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeIndex(SLUG, { current: 'gone0000', order: ['first000'] })
    expect(loadRoutes(SLUG).current).toBe('first000')
  })

  it('rebuilds an index it cannot read from the routes themselves', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    localStorage.setItem(indexKey(SLUG), 'not json')
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['First'])
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000'] })
  })

  it('reads only its own dungeon’s routes', () => {
    writeRouteString('murder-row', 'other000', routeNamed('Elsewhere'))
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['New route'])
  })
})

describe('Saving a route', () => {
  it('lists a fresh dungeon’s first route on its first save', () => {
    const first = routeNamed('First')
    saveRoute(SLUG, 'first000', first)
    expect(readRouteString(SLUG, 'first000')).toBe(first)
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000'] })
  })

  it('lists a route the index does not name yet, keeping the current one', () => {
    writeIndex(SLUG, { current: 'first000', order: ['first000'] })
    saveRoute(SLUG, 'second00', routeNamed('Second'))
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000', 'second00'] })
  })

  it('leaves the index alone for a route it already names', () => {
    writeIndex(SLUG, { current: 'second00', order: ['first000', 'second00'] })
    saveRoute(SLUG, 'first000', routeNamed('First'))
    expect(indexNow()).toEqual({ current: 'second00', order: ['first000', 'second00'] })
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts`
Expected: FAIL — `Failed to resolve import "./routeStore"`.

- [ ] **Step 3: Write the store**

Create `src/lib/mdt/routeStore.ts`:

```ts
// ABOUTME: A dungeon's routes in localStorage: one key per route, an index naming their order and
// ABOUTME: the current one, and a read that repairs the index from the keys. Plain functions, no React.

import { DEFAULT_ROUTE_NAME, luaToRoute } from './route'
import { decodeMdtString, encodeMdtString } from './string'

/**
 * Where a dungeon's routes live.
 *
 * `midnight-codex:routes:<slug>` is the index; `midnight-codex:routes:<slug>:<id>` is one route, as
 * the MDT string the app has always saved. The index is a hint and the keys are the truth: a key
 * the index does not name is listed anyway, so no route that a write cut short — or a second tab
 * writing its own index — left unnamed can drop out of sight.
 */
const PREFIX = 'midnight-codex:routes:'
export const indexKey = (slug: string) => `${PREFIX}${slug}`
export const routeKey = (slug: string, id: string) => `${indexKey(slug)}:${id}`

export interface RouteEntry {
  id: string
  name: string
}

/** The index as stored: the order of the list, and the route open. */
export interface RouteIndex {
  current: string
  order: string[]
}

/** A dungeon's routes, ready to show: in order, each with the name its string carries. */
export interface StoredRoutes {
  current: string
  entries: RouteEntry[]
}

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/**
 * Eight characters of `ID_ALPHABET`. 36 does not divide 256, so the first four characters come up
 * slightly more often than the rest: harmless for an id, which has to be distinct, not secret.
 */
function randomId(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (byte) => ID_ALPHABET[byte % ID_ALPHABET.length],
  ).join('')
}

/** An id no route of the dungeon has. `draw` is where ids come from: a parameter for the tests. */
export function newRouteId(taken: Iterable<string>, draw: () => string = randomId): string {
  const used = new Set(taken)
  let id = draw()
  while (used.has(id)) id = draw()
  return id
}

/**
 * `name`, or the first of `name 2`, `name 3`, … that no route has. MDT's suffix
 * (`Modules/Presets.lua:466-474`), searched to the first free one: MDT's single pass can still hand
 * out a name another route has.
 */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  if (!used.has(name)) return name
  let n = 2
  while (used.has(`${name} ${n}`)) n++
  return `${name} ${n}`
}

/** The name a stored route carries, or null when it is no route this app can open. */
export function routeName(mdt: string): string | null {
  try {
    return luaToRoute(decodeMdtString(mdt).table).name
  } catch {
    return null
  }
}

/** The same route under another name, re-encoded with the deflate variant it came with. */
export function retitle(mdt: string, name: string): string {
  const decoded = decodeMdtString(mdt)
  const table = new Map(decoded.table)
  table.set('text', name)
  return encodeMdtString(table, decoded.deflate)
}

export const readRouteString = (slug: string, id: string): string | null =>
  localStorage.getItem(routeKey(slug, id))

export const writeRouteString = (slug: string, id: string, mdt: string): void =>
  localStorage.setItem(routeKey(slug, id), mdt)

export const deleteRouteString = (slug: string, id: string): void =>
  localStorage.removeItem(routeKey(slug, id))

export const writeIndex = (slug: string, index: RouteIndex): void =>
  localStorage.setItem(indexKey(slug), JSON.stringify(index))

/** The index, or null when there is none or it is not one: the keys rebuild it either way. */
function readIndex(slug: string): RouteIndex | null {
  const raw = localStorage.getItem(indexKey(slug))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<RouteIndex> | null
    if (
      typeof parsed?.current === 'string' &&
      Array.isArray(parsed.order) &&
      parsed.order.every((id) => typeof id === 'string')
    ) {
      return { current: parsed.current, order: parsed.order }
    }
  } catch {
    // Not JSON: rebuilt below from the keys.
  }
  return null
}

/** Every route key of the dungeon, by id, readable or not. */
function scanRouteStrings(slug: string): Map<string, string> {
  const prefix = `${indexKey(slug)}:`
  const found = new Map<string, string>()
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(prefix)) found.set(key.slice(prefix.length), localStorage.getItem(key) ?? '')
  }
  return found
}

/**
 * The dungeon's routes, ready to open: the index reconciled with the keys, and what was reconciled
 * written back. A route that does not decode is left out of the list and left in storage: what
 * cannot be read is not deleted. A dungeon with no route yet gets one empty route that exists only
 * in memory until its first edit (`saveRoute`), so a visit alone writes nothing.
 */
export function loadRoutes(slug: string): StoredRoutes {
  const index = readIndex(slug)
  const strings = scanRouteStrings(slug)
  const names = new Map<string, string>()
  for (const [id, mdt] of strings) {
    const name = routeName(mdt)
    if (name !== null) names.set(id, name)
  }

  // The index's order first, then every route it does not name, so none drops out of sight.
  const order = (index?.order ?? []).filter((id) => names.has(id))
  for (const id of [...names.keys()].sort()) if (!order.includes(id)) order.push(id)

  if (order.length === 0) {
    const id = newRouteId(strings.keys())
    return { current: id, entries: [{ id, name: DEFAULT_ROUTE_NAME }] }
  }

  const current = index && order.includes(index.current) ? index.current : order[0]
  if (!index || index.current !== current || index.order.join() !== order.join()) {
    try {
      writeIndex(slug, { current, order })
    } catch {
      // Storage refused it: the same repair runs on the next mount.
    }
  }
  return { current, entries: order.map((id) => ({ id, name: names.get(id)! })) }
}

/**
 * Writes a route on an edit, and lists it if the index does not name it yet: a fresh dungeon's
 * first route, kept in memory until now, becomes the index's current one.
 */
export function saveRoute(slug: string, id: string, mdt: string): void {
  writeRouteString(slug, id, mdt)
  const index = readIndex(slug)
  if (!index) writeIndex(slug, { current: id, order: [id] })
  else if (!index.order.includes(id)) writeIndex(slug, { current: index.current, order: [...index.order, id] })
}
```

- [ ] **Step 4: Run them and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts`
Expected: PASS, every test.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — expected: no output, exit 0.

```bash
git add src/lib/mdt/routeStore.ts src/lib/mdt/routeStore.test.ts
git commit -q -F - <<'EOF'
Store a dungeon's routes under one key each, with an index

A dungeon is about to hold several routes. Each gets its own key, so an edit
rewrites only its route; an index keeps their order and the one open. The keys
are the truth and the index a hint: reading the list lists a key the index
forgot, so a route cut off by a failed write or another tab stays visible.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: Migrate today's single route into the list

**Files:**
- Modify: `src/lib/mdt/routeStore.ts`
- Test: `src/lib/mdt/routeStore.test.ts`

**Interfaces:**
- Consumes: everything Task 1 produced.
- Produces: `legacyKey(slug: string): string` (`midnight-codex:route:<slug>`) and
  `legacyStashKey(slug: string): string` (`…:stashed`), for Task 3's tests. `loadRoutes` now
  migrates.

- [ ] **Step 1: Write the failing tests**

Add `legacyKey` and `legacyStashKey` to the import from `./routeStore`, then append:

```ts
const FILLER = 'filler'

/**
 * Fills what is left of jsdom's real storage quota, which refuses a write past it with
 * `QuotaExceededError` (`jsdom/lib/jsdom/living/webstorage/Storage-impl.js`), so the next write of
 * any size is refused as a full browser refuses it.
 */
function fillStorage() {
  let low = 0
  let high = 10_000_000
  while (high - low > 1) {
    const size = Math.floor((low + high) / 2)
    try {
      localStorage.setItem(FILLER, 'x'.repeat(size))
      low = size
    } catch {
      high = size
    }
  }
  localStorage.setItem(FILLER, 'x'.repeat(low))
}

/** Every key storage holds under the dungeon's route prefix. */
const routeKeysNow = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) =>
    k.startsWith(indexKey(SLUG)),
  )

describe('Migrating the route saved before routes had a list', () => {
  it('makes it the only route and the current one, its string unchanged, and drops the old key', () => {
    const before = routeNamed('Saved before')
    localStorage.setItem(legacyKey(SLUG), before)
    const list = loadRoutes(SLUG)
    expect(list.entries).toEqual([{ id: list.current, name: 'Saved before' }])
    expect(readRouteString(SLUG, list.current)).toBe(before)
    expect(indexNow()).toEqual({ current: list.current, order: [list.current] })
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('takes a stash that decodes over the key beside it, as the mount before it did', () => {
    localStorage.setItem(legacyKey(SLUG), routeNamed('The room’s route'))
    localStorage.setItem(legacyStashKey(SLUG), routeNamed('My own route'))
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['My own route'])
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('takes the key when the stash beside it does not decode', () => {
    localStorage.setItem(legacyKey(SLUG), routeNamed('My own route'))
    localStorage.setItem(legacyStashKey(SLUG), 'corrupted content')
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['My own route'])
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('discards a saved route that does not decode, as the mount before it did', () => {
    localStorage.setItem(legacyKey(SLUG), 'corrupted content')
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['New route'])
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('adds a route an older tab saved after the migration, under a free name', () => {
    writeRouteString(SLUG, 'first000', routeNamed('Week 5'))
    writeIndex(SLUG, { current: 'first000', order: ['first000'] })
    localStorage.setItem(legacyKey(SLUG), routeNamed('Week 5'))
    const list = loadRoutes(SLUG)
    expect(list.entries.map((e) => e.name)).toEqual(['Week 5', 'Week 5 2'])
    expect(list.current).toBe('first000')
    const added = list.entries[1].id
    expect(decodeMdtString(readRouteString(SLUG, added)!).table.get('text')).toBe('Week 5 2')
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('leaves the old key where it is when storage refuses the copy, and migrates on the next try', () => {
    const before = routeNamed('Saved before')
    localStorage.setItem(legacyKey(SLUG), before)
    fillStorage()
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['New route'])
    expect(localStorage.getItem(legacyKey(SLUG))).toBe(before)
    expect(routeKeysNow()).toEqual([])

    localStorage.removeItem(FILLER)
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['Saved before'])
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts`
Expected: FAIL — `legacyKey` is not exported (SyntaxError / `is not a function`).

- [ ] **Step 3: Write the migration**

In `src/lib/mdt/routeStore.ts`, add after `routeKey`:

```ts
/** The one key each dungeon had before it could hold several routes, and its session stash. */
export const legacyKey = (slug: string) => `midnight-codex:route:${slug}`
export const legacyStashKey = (slug: string) => `${legacyKey(slug)}:stashed`
```

Add before `loadRoutes`:

```ts
/**
 * The route the build before this one would have opened: its stash if it decodes — the reader's own
 * route, set aside in a session the tab was closed during — else the key beside it. A string that
 * does not decode is discarded, as that build's mount discarded it.
 */
function readLegacy(slug: string): { mdt: string; name: string } | null {
  for (const key of [legacyStashKey(slug), legacyKey(slug)]) {
    const mdt = localStorage.getItem(key)
    if (mdt === null) continue
    const name = routeName(mdt)
    if (name !== null) return { mdt, name }
    localStorage.removeItem(key)
  }
  return null
}

/**
 * Moves the route a dungeon had before it could hold several into the list: copied under a key of
 * its own, named by the index, and only then are the old keys removed. Returns it, or null when
 * there was none or storage refused the copy — the old keys then stay, for the next mount to try
 * again. Runs whenever the old key exists: once for nearly everybody, and again only if a tab still
 * running the build before this one wrote it afterwards.
 */
function migrateLegacy(
  slug: string,
  list: { current: string | undefined; order: string[] },
  names: Map<string, string>,
  taken: Iterable<string>,
): RouteEntry | null {
  const legacy = readLegacy(slug)
  if (!legacy) return null
  const id = newRouteId(taken)
  // Alone it keeps its name; beside routes the list already holds, it takes a free one.
  const name = list.order.length ? uniqueName(legacy.name, names.values()) : legacy.name
  try {
    writeRouteString(slug, id, name === legacy.name ? legacy.mdt : retitle(legacy.mdt, name))
    writeIndex(slug, { current: list.current ?? id, order: [...list.order, id] })
  } catch {
    // A copy the index does not name would be listed next mount beside a second copy: it goes.
    deleteRouteString(slug, id)
    return null
  }
  localStorage.removeItem(legacyStashKey(slug))
  localStorage.removeItem(legacyKey(slug))
  return { id, name }
}
```

In `loadRoutes`, replace everything from `if (order.length === 0) {` to the end of the function
with:

```ts
  // Undefined when no route decodes yet: a migrated route, or a fresh one, becomes current then.
  let current: string | undefined = index && order.includes(index.current) ? index.current : order[0]

  const migrated = migrateLegacy(slug, { current, order }, names, strings.keys())
  if (migrated) {
    order.push(migrated.id)
    names.set(migrated.id, migrated.name)
    current ??= migrated.id
  }

  if (current === undefined) {
    const id = newRouteId(strings.keys())
    return { current: id, entries: [{ id, name: DEFAULT_ROUTE_NAME }] }
  }

  if (!index || index.current !== current || index.order.join() !== order.join()) {
    try {
      writeIndex(slug, { current, order })
    } catch {
      // Storage refused it: the same repair runs on the next mount.
    }
  }
  return { current, entries: order.map((id) => ({ id, name: names.get(id)! })) }
}
```

Update the
`loadRoutes` doc comment's first sentence to: "The dungeon's routes, ready to open: the route saved
before the list existed migrated in, the index reconciled with the keys, and what was reconciled
written back." Update the file's second `ABOUTME` line to: `// ABOUTME: the current one, a read
that repairs the index, and the migration from the single key before it.`

- [ ] **Step 4: Run them and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts`
Expected: PASS, every test, Task 1's included.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — expected: exit 0.

```bash
git add src/lib/mdt/routeStore.ts src/lib/mdt/routeStore.test.ts
git commit -q -F - <<'EOF'
Migrate the route each dungeon had into its list of routes

Every reader with a saved route has it under the single key the app used
until now, or set aside under its stash after a tab closed mid-session. The
read now copies it, verbatim, into a route key of its own, names it in the
index, and only then removes the old keys, so a refused write leaves the route
where it was for the next try.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: Open and save through the store; a guest saves nothing

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (lines 47-56, 352-355, 379-412, 501-503, 565-578,
  951-1020, the return at 1110-1124)
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `loadRoutes`, `readRouteString`, `saveRoute`, `RouteEntry`, `StoredRoutes` (Task 1);
  `legacyKey`, `legacyStashKey` (Task 2, tests only).
- Produces, for Tasks 4 and 7:
  ```ts
  export interface RouteList {
    entries: RouteEntry[]
    current: string
    locked: boolean
  }
  ```
  and `routeList: RouteList` in `useRouteDoc`'s return value. Internally: `stored`/`setStored`
  state, `openDoc(mdt: string | null): Y.Doc` at module level, `guest` and `locked` booleans.

- [ ] **Step 1: Point the existing tests at the store, and write the new ones**

In `src/lib/mdt/useRouteDoc.test.tsx`:

1. Add to the imports: `import { legacyKey, legacyStashKey, readRouteString, writeIndex, writeRouteString } from './routeStore'`.
2. Replace `const storageKey = \`midnight-codex:route:${SLUG}\`` (line 92) with nothing, and
   every remaining `storageKey` with `legacyKey(SLUG)`: these tests seed today's storage, which
   is exactly what the migration must honour.
3. In `describe('Local persistence', …)`, replace the first test's read
   `const saved = localStorage.getItem(storageKey)` with
   `const saved = readRouteString(SLUG, result.current.routeList.current)`. Leave the other two
   tests as they are (with `legacyKey(SLUG)`), and append:

```ts
  it('opens the route saved before routes had a list, and moves it into the list', () => {
    localStorage.setItem(legacyKey(SLUG), mdtString([{ color: nextColor(0), clones: packA }], 'Saved before'))
    const { result } = mount()
    expect(result.current.route.name).toBe('Saved before')
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    expect(result.current.routeList.entries).toEqual([{ id: result.current.routeList.current, name: 'Saved before' }])
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('opens the list’s current route', () => {
    writeRouteString(SLUG, 'first000', mdtString([], 'First'))
    writeRouteString(SLUG, 'second00', mdtString([], 'Second'))
    writeIndex(SLUG, { current: 'second00', order: ['first000', 'second00'] })
    const { result } = mount()
    expect(result.current.route.name).toBe('Second')
    expect(result.current.routeList.entries.map((e) => e.name)).toEqual(['First', 'Second'])
  })

  it('saves an edit to the current route alone', () => {
    const first = mdtString([], 'First')
    writeRouteString(SLUG, 'first000', first)
    writeRouteString(SLUG, 'second00', mdtString([], 'Second'))
    writeIndex(SLUG, { current: 'second00', order: ['first000', 'second00'] })
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    expect(readRouteString(SLUG, 'first000')).toBe(first)
    const second = luaToRoute(decodeMdtString(readRouteString(SLUG, 'second00')!).table)
    expect(firstPullKeys(second)).toEqual(keysOf(packA))
  })

  it('names the current route in the list as it is typed', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Typed'))
    expect(result.current.routeList.entries[0].name).toBe('Typed')
  })
```

4. Replace the whole `describe('The stashed local route', …)` block (lines 954-1030) with the
   block below. Each old test's intent survives: the local route outlives a session, a stash the
   previous build left is honoured once, a corrupt one destroys nothing, and leaving never traps.

```ts
describe('A guest’s session and the reader’s own routes', () => {
  /** A saved local route, as the build before the route list saved it. */
  const saveLocalRoute = () => {
    const route = emptyRoute(SLUG, MDT_INDEX)
    route.name = 'My own route'
    localStorage.setItem(legacyKey(SLUG), encodeMdtString(routeToLua(route)))
  }

  /**
   * Every route key and value in storage — the list's and the single key before it — to compare
   * before and after. Route keys only: what else a session may keep there is not under test.
   */
  const storageNow = () =>
    Object.fromEntries(
      Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
        .filter((key) => key.startsWith('midnight-codex:route'))
        .map((key) => [key, localStorage.getItem(key)]),
    )

  it('writes nothing of the room’s route over the reader’s own', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    const before = storageNow()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    act(() => result.current.actions.toggleClones(0, packB))
    act(() => result.current.actions.setName('The room’s route'))
    expect(storageNow()).toEqual(before)
    unmount()
  })

  it('gives it back on leaving', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    act(() => result.current.actions.setName('The room’s route'))
    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('needs nothing at startup when a tab was closed mid-session', () => {
    saveLocalRoute()
    const first = mount()
    act(() => first.result.current.joinRoom('GGGGGG', 'guest'))
    act(() => first.result.current.actions.setName('The room’s route'))
    first.unmount()

    const { result } = mount()
    expect(result.current.route.name).toBe('My own route')
  })

  it('honours a stash the previous build left when a tab was closed mid-session', () => {
    saveLocalRoute()
    const stashed = localStorage.getItem(legacyKey(SLUG))!
    localStorage.setItem(legacyStashKey(SLUG), stashed)
    localStorage.setItem(legacyKey(SLUG), encodeMdtString(routeToLua(emptyRoute(SLUG, MDT_INDEX))))

    const { result } = mount()
    expect(result.current.route.name).toBe('My own route')
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('leaves the reader’s routes untouched when hopping from one room to another', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    const before = storageNow()
    act(() => result.current.joinRoom('HHHHHH', 'guest'))
    act(() => result.current.actions.setName('Another room’s route'))
    expect(storageNow()).toEqual(before)
    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('saves a host’s session to the host’s own route, whose document is the room', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'host'))
    act(() => result.current.actions.setName('Hosted'))
    const saved = readRouteString(SLUG, result.current.routeList.current)!
    expect(luaToRoute(decodeMdtString(saved).table).name).toBe('Hosted')
    unmount()
  })

  it('brings its own route, not the room’s, to a room it opens straight after being a guest', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    act(() => result.current.actions.setName('The room’s route'))
    act(() => result.current.joinRoom('IIIIII', 'host'))
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('does not let an undecodable stash destroy the route already on file', () => {
    saveLocalRoute()
    localStorage.setItem(legacyStashKey(SLUG), 'corrupted content')

    const { result } = mount()
    expect(result.current.route.name).toBe('My own route')
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('still leaves when the route it would reopen no longer decodes', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    writeRouteString(SLUG, result.current.routeList.current, 'corrupted content')

    expect(() => act(() => result.current.leaveRoom())).not.toThrow()
    expect(result.current.collab.status).toBe('off')
    expect(result.current.route.pulls).toHaveLength(1)
    unmount()
  })
})

describe('The route list during a session', () => {
  it('is locked from joining to leaving, paused included', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    expect(result.current.routeList.locked).toBe(false)
    act(() => result.current.joinRoom('LOCK01', 'host'))
    expect(result.current.routeList.locked).toBe(true)
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')
    expect(result.current.routeList.locked).toBe(true)
    act(() => result.current.leaveRoom())
    expect(result.current.routeList.locked).toBe(false)
    unmount()
  })
})
```

`setVisibility` is declared further down the file (`const setVisibility = …`, near line 1294):
move that declaration up to just after `firstPullKeys` (line 104) so both blocks can use it, and
check how `describe('An idle session pauses itself', …)` restores real timers and visibility
(`afterEach`) — give the new `describe` the same `afterEach`. Grep the file for `GGGGGG`,
`HHHHHH`, `IIIIII` and `LOCK01` first: only the block above may use them.

5. In `describe('An idle session pauses itself', …)`, the test 'gives the local route back when
   leaving a paused guest session' keeps its body (now with `legacyKey(SLUG)`); reword its comment
   to: "A local route on file before a guest joins someone else's room. Decision 5 promises that a
   pause does not change what leaving gives back — 'a pause is not a departure' — but every other
   pause test here joins as `'host'`, whose own route is the room."

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx`
Expected: FAIL — `result.current.routeList` is undefined in the new tests; 'writes nothing of the
room's route over the reader's own' fails because the guest's edits are saved.

- [ ] **Step 3: Write the code**

In `src/lib/mdt/useRouteDoc.ts`:

1. Imports: add
   `import { loadRoutes, readRouteString, saveRoute, type RouteEntry, type StoredRoutes } from './routeStore'`.
2. Delete `storageKey` (line 47) and `stashKey` with its comment (lines 49-56): this task removes
   their last users.
3. After `seed` (ends line 286), add:

```ts
/** A document holding a stored route, or an empty one for a route not written yet. */
function openDoc(mdt: string | null): Y.Doc {
  const doc = new Y.Doc()
  if (mdt) {
    try {
      seed(doc, luaToRoute(decodeMdtString(mdt).table), mdt)
    } catch {
      // `loadRoutes` lists only what decodes; a route spoiled since opens empty rather than throwing.
    }
  }
  return doc
}

/** A dungeon's routes, as the route panel lists them. */
export interface RouteList {
  /** In order, each under the name storage holds; the current one's follows its document as typed. */
  entries: RouteEntry[]
  current: string
  /** True while a session is open, paused included: the route on screen is the room's. */
  locked: boolean
}
```

4. In `CollabState.status`'s comment (lines 352-355), replace "The room and the stash are kept,
   so `resumeRoom` puts the session back and `leaveRoom` still gives the local route back." with
   "The room is kept, so `resumeRoom` puts the session back, and `leaveRoom` still opens the
   reader's own route again."
5. Replace the document's initial state (lines 380-412, from `const [doc, setDoc] = useState(() => {`
   to its closing `})`) with:

```ts
  /**
   * The dungeon's routes as storage holds them (`routeStore.ts`): read once at mount — migrating the
   * single route a dungeon had before, and the stash a session left it under — then kept in step
   * with storage by every save and every list action. `current` names the route the document
   * holds, except during a guest's session, when the document is the room's.
   */
  const [stored, setStored] = useState<StoredRoutes>(() => loadRoutes(slug))
  const [doc, setDoc] = useState(() => openDoc(readRouteString(slug, stored.current)))
```

6. In `pauseSession`'s comment (line 501), replace "the document, the room and the stash all
   survive a pause" with "the document and the room both survive a pause".
7. After `const [collab, setCollab] = useState<CollabState>(…)` (ends line 442), add:

```ts
  /** A guest's document is the room's route, which is no route of this reader's. */
  const guest = collab.mode === 'guest'
  const locked = collab.status !== 'off'
```

8. Replace the save effect (lines 565-578) with:

```ts
  // Local save, as an MDT string: that format already carries everything, including what we cannot
  // edit and hand back on re-export. Saved to the current route's key, never to a guest's: the room's
  // route is saved nowhere, so a reader's own routes are never touched by someone else's session.
  useEffect(() => {
    if (guest) return
    const id = stored.current
    const handler = () => {
      const current = readRoute(doc.getMap('route'), slug, mdtIndex)
      try {
        saveRoute(slug, id, encodeMdtString(routeToLua(current)))
      } catch {
        // Quota exceeded or private browsing: must never interrupt editing.
      }
      // The list names each route as storage does, so the current one follows its name as typed.
      setStored((s) =>
        s.entries.some((e) => e.id === id && e.name !== current.name)
          ? { ...s, entries: s.entries.map((e) => (e.id === id ? { ...e, name: current.name } : e)) }
          : s,
      )
    }
    doc.on('update', handler)
    return () => doc.off('update', handler)
  }, [doc, slug, mdtIndex, guest, stored.current])
```

9. In `joinRoom` (lines 951-1002): delete the stash block (lines 956-962, the comment "Only on
   the way in from local editing…" and its `if`). Replace
   `const target = mode === 'guest' ? new Y.Doc() : doc` with:

```ts
      // A host brings its own route — even straight after being a guest, when the document on
      // screen is the room it is leaving, which is no route of this reader's.
      const target =
        mode === 'guest' ? new Y.Doc() : guest ? openDoc(readRouteString(slug, stored.current)) : doc
```

   and set its dependency list to `[doc, slug, collab.identity, guest, stored.current, closeSession]`.
10. Replace `leaveRoom` (lines 1004-1020) with:

```ts
  const leaveRoom = useCallback(() => {
    closeSession()
    pausedRef.current = false
    // A guest's document was the room's route, and its own routes were never touched: leaving opens
    // again the route it had open. A host's document is its own route, and stays.
    if (guest) setDoc(openDoc(readRouteString(slug, stored.current)))
    setCollab((c) => ({ ...c, status: 'off', room: null, peers: [], synced: false, mode: null }))
  }, [closeSession, slug, guest, stored.current])
```

11. Before the `return {` of the hook, add:

```ts
  const routeList = useMemo<RouteList>(
    () => ({ entries: stored.entries, current: stored.current, locked }),
    [stored, locked],
  )
```

    and add `routeList,` to the returned object, after `actions,`.

- [ ] **Step 4: Run the file, then the whole suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx`
Expected: PASS. Then `npm test -- --reporter=verbose > "C:/Users/damien/AppData/Local/Temp/claude/s/779726541762/scratchpad/task3.txt" 2>&1`
and read its summary and any `stderr` lines: every file passes, no new console output.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — expected: exit 0.

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -q -F - <<'EOF'
Open and save the current route of the list, and nothing of a guest's

The document now opens the list's current route and saves every edit to that
route's own key. A guest's document is the room's route, which belongs to no
route of the reader's, so it is saved nowhere: the reader's routes are never
touched by a session, leaving simply opens the current route again, and the
stash that used to protect the one route a dungeon had is gone.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: The list's actions

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (imports; new `RouteListActions` interface beside
  `RouteList`; a `useMemo` placed after `leaveRoom` and before `setCursor`; the return)
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `stored`, `setStored`, `openDoc`, `guest`, `locked`, `RouteList` (Task 3);
  `newRouteId`, `uniqueName`, `retitle`, `writeIndex`, `writeRouteString`, `deleteRouteString`,
  `readRouteString` (Task 1).
- Produces, for Task 7:
  ```ts
  export interface RouteListActions {
    open(id: string): Route
    create(): Route
    duplicate(): Route
    remove(): Route
    add(mdtString: string): Route
    keepCopy(): string
  }
  ```
  and `listActions: RouteListActions` in the hook's return value.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/mdt/useRouteDoc.test.tsx` (grep for `LIST01`–`LIST03` first):

```ts
describe('The route list', () => {
  const namesOf = (hook: ReturnType<typeof useRouteDoc>) => hook.routeList.entries.map((e) => e.name)
  const note: MdtNote = { kind: 'note', at: { x: 10, y: 10 }, sublevel: 1, text: 'here' }

  it('creates an empty route under a free name and opens it', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    let opened: Route | undefined
    act(() => {
      opened = result.current.listActions.create()
    })
    expect(opened!.name).toBe('New route 2')
    expect(result.current.route.name).toBe('New route 2')
    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(namesOf(result.current)).toEqual(['New route', 'New route 2'])
    expect(result.current.routeList.current).toBe(result.current.routeList.entries[1].id)
  })

  it('keeps the route it leaves, though nothing was drawn on it', () => {
    const first = mount()
    act(() => void first.result.current.listActions.create())
    first.unmount()

    const { result } = mount()
    expect(namesOf(result.current)).toEqual(['New route', 'New route 2'])
    expect(result.current.route.name).toBe('New route 2')
  })

  it('duplicates the route on screen under a free name, and opens the copy', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Week 5'))
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => void result.current.listActions.duplicate())
    expect(result.current.route.name).toBe('Week 5 2')
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    expect(namesOf(result.current)).toEqual(['Week 5', 'Week 5 2'])
  })

  it('leaves the uid out of a copy, as MDT does, and keeps it on the original', () => {
    const { result } = mount()
    const fromMdt = encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, 'From MDT'), uid: 'Abc(1)Def2G' }))
    act(() => void result.current.listActions.add(fromMdt))
    act(() => void result.current.listActions.duplicate())
    const [, original, copy] = result.current.routeList.entries
    const uidOf = (id: string) => decodeMdtString(readRouteString(SLUG, id)!).table.get('uid')
    expect(uidOf(original.id)).toBe('Abc(1)Def2G')
    expect(uidOf(copy.id)).toBeUndefined()
  })

  it('switches between routes, each keeping its own pulls', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => void result.current.listActions.create())
    act(() => result.current.actions.toggleClones(0, packB))
    const [first, second] = result.current.routeList.entries
    act(() => void result.current.listActions.open(first.id))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    act(() => void result.current.listActions.open(second.id))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
  })

  it('gives each route its own undo history', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(note))
    expect(result.current.canUndo).toBe(true)
    act(() => void result.current.listActions.create())
    expect(result.current.canUndo).toBe(false)
  })

  it('deletes the current route and opens the one above it, as MDT does', () => {
    const { result } = mount()
    act(() => void result.current.listActions.create())
    act(() => void result.current.listActions.create())
    const [, second, third] = result.current.routeList.entries
    act(() => void result.current.listActions.remove())
    expect(result.current.routeList.current).toBe(second.id)
    expect(namesOf(result.current)).toEqual(['New route', 'New route 2'])
    expect(readRouteString(SLUG, third.id)).toBeNull()
  })

  it('opens the next route when the first one is deleted', () => {
    const { result } = mount()
    act(() => void result.current.listActions.create())
    const [first, second] = result.current.routeList.entries
    act(() => void result.current.listActions.open(first.id))
    act(() => void result.current.listActions.remove())
    expect(result.current.routeList.current).toBe(second.id)
    expect(result.current.route.name).toBe('New route 2')
  })

  it('never deletes the last route', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Only'))
    act(() => void result.current.listActions.remove())
    expect(namesOf(result.current)).toEqual(['Only'])
    expect(result.current.route.name).toBe('Only')
  })

  it('adds an imported route and opens it, keeping the one before', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => void result.current.listActions.add(mdtString([{ color: nextColor(0), clones: packB }], 'Thursday')))
    expect(result.current.route.name).toBe('Thursday')
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
    expect(namesOf(result.current)).toEqual(['New route', 'Thursday'])
  })

  it('gives an import a free name when its own is taken', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Thursday'))
    act(() => void result.current.listActions.add(mdtString([], 'Thursday')))
    expect(result.current.route.name).toBe('Thursday 2')
    const added = readRouteString(SLUG, result.current.routeList.current)!
    expect(decodeMdtString(added).table.get('text')).toBe('Thursday 2')
  })

  runDrawn('refuses another dungeon’s route, adding nothing', () => {
    const { result } = mount()
    expect(() => result.current.listActions.add(drawn)).toThrow(MdtUserError)
    expect(result.current.routeList.entries).toHaveLength(1)
  })

  it('finds every change to the list again after a remount', () => {
    const first = mount()
    act(() => first.result.current.actions.setName('First'))
    act(() => void first.result.current.listActions.create())
    act(() => first.result.current.actions.setName('Second'))
    act(() => void first.result.current.listActions.duplicate())
    act(() => void first.result.current.listActions.open(first.result.current.routeList.entries[0].id))
    first.unmount()

    const { result } = mount()
    expect(namesOf(result.current)).toEqual(['First', 'Second', 'Second 2'])
    expect(result.current.route.name).toBe('First')
  })

  it('stays as it is while a session is open', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('LIST01', 'host'))
    act(() => void result.current.listActions.create())
    act(() => void result.current.listActions.duplicate())
    act(() => void result.current.listActions.remove())
    expect(result.current.routeList.entries).toHaveLength(1)
    unmount()
  })

  it('lists an import during a session without taking the shared route off the screen', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.joinRoom('LIST02', 'host'))
    act(() => void result.current.listActions.add(mdtString([], 'Thursday')))
    expect(namesOf(result.current)).toEqual(['New route', 'Thursday'])
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    unmount()
  })

  it('keeps a copy of the room’s route for a guest, and opens the reader’s own on leaving', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.setName('My own route'))
    act(() => result.current.joinRoom('LIST03', 'guest'))
    act(() => result.current.actions.toggleClones(0, packB))
    let kept = ''
    act(() => {
      kept = result.current.listActions.keepCopy()
    })
    expect(kept).toBe('New route')
    // Still the room's route on screen: a copy is kept, not opened.
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))

    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    expect(namesOf(result.current)).toEqual(['My own route', 'New route'])
    act(() => void result.current.listActions.open(result.current.routeList.entries[1].id))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
    unmount()
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "The route list"`
Expected: FAIL — `result.current.listActions` is undefined.

- [ ] **Step 3: Write the actions**

In `src/lib/mdt/useRouteDoc.ts`:

1. Extend the store import to
   `import { deleteRouteString, loadRoutes, newRouteId, readRouteString, retitle, saveRoute, uniqueName, writeIndex, writeRouteString, type RouteEntry, type StoredRoutes } from './routeStore'`
   and add `emptyRoute` to the import from `./route`.
2. After the `RouteList` interface, add:

```ts
/**
 * What can be done to the list. Each action returns the route on screen afterwards, which the panel
 * picks its current pull from, as it does after an import.
 */
export interface RouteListActions {
  open(id: string): Route
  /** An empty route under a free name — `New route`, `New route 2` — opened. */
  create(): Route
  /** The route on screen under a free name, without its `uid` (MDT, `Modules/Presets.lua:350`), opened. */
  duplicate(): Route
  /** Deletes the current route and opens the one above it (MDT, `Presets.lua:254-260`), or the next. */
  remove(): Route
  /**
   * Adds a route from an MDT string under a free name, keeping its `uid`, and opens it. Refuses another
   * dungeon's, as `importRoute` does. During a session it is listed without being opened.
   */
  add(mdtString: string): Route
  /** Lists the route on screen as a new route, without opening it: a guest's copy of the room's. */
  keepCopy(): string
}
```

3. After `leaveRoom`, add:

```ts
  /**
   * The list's actions. Each writes before it shows: a new route's key before the index names it,
   * and the index forgetting a route before its key goes (`routeStore.ts`). While a session holds the
   * screen, nothing here opens another route: that would take the shared document away from the room.
   */
  const listActions = useMemo<RouteListActions>(() => {
    const onScreen = () => readRoute(doc.getMap('route'), slug, mdtIndex)
    const shown = (target: Y.Doc) => readRoute(target.getMap('route'), slug, mdtIndex)
    const names = () => stored.entries.map((e) => e.name)

    /**
     * Writes the route on screen to its key before the list moves on, so every route the index names
     * has one — a fresh dungeon's first route too, though nothing was drawn on it.
     */
    const keepCurrent = () => {
      if (!guest) writeRouteString(slug, stored.current, encodeMdtString(routeToLua(onScreen())))
    }

    /** Writes `next`'s index, makes it the list, and shows `target` if there is one. */
    const commit = (next: StoredRoutes, target: Y.Doc | null) => {
      writeIndex(slug, { current: next.current, order: next.entries.map((e) => e.id) })
      setStored(next)
      if (target) setDoc(target)
    }

    /** Writes a new route, lists it last, and opens it if asked and no session holds the screen. */
    const append = (mdt: string, name: string, open: boolean): Route => {
      keepCurrent()
      const id = newRouteId(stored.entries.map((e) => e.id))
      writeRouteString(slug, id, mdt)
      const target = open && !locked ? openDoc(mdt) : null
      commit({ current: target ? id : stored.current, entries: [...stored.entries, { id, name }] }, target)
      return target ? shown(target) : onScreen()
    }

    return {
      open: (id) => {
        if (locked || id === stored.current || !stored.entries.some((e) => e.id === id)) return onScreen()
        keepCurrent()
        const target = openDoc(readRouteString(slug, id))
        commit({ current: id, entries: stored.entries }, target)
        return shown(target)
      },

      create: () => {
        if (locked) return onScreen()
        const name = uniqueName(DEFAULT_ROUTE_NAME, names())
        return append(encodeMdtString(routeToLua(emptyRoute(slug, mdtIndex, name))), name, true)
      },

      duplicate: () => {
        if (locked) return onScreen()
        const route = onScreen()
        const name = uniqueName(route.name, names())
        const table = routeToLua({ ...route, name })
        // A copy is another route: MDT clears the uid of every route it copies.
        table.delete('uid')
        return append(encodeMdtString(table), name, true)
      },

      remove: () => {
        if (locked || stored.entries.length < 2) return onScreen()
        const at = stored.entries.findIndex((e) => e.id === stored.current)
        const left = stored.entries.filter((e) => e.id !== stored.current)
        const next = left[Math.max(0, at - 1)]
        const target = openDoc(readRouteString(slug, next.id))
        commit({ current: next.id, entries: left }, target)
        deleteRouteString(slug, stored.current)
        return shown(target)
      },

      add: (mdtString) => {
        const decoded = decodeMdtString(mdtString)
        const imported = luaToRoute(decoded.table)
        // The same refusal as `importRoute`'s, before anything is written.
        if (imported.slug !== slug) throw new MdtUserError('wrongDungeon', { slug: imported.slug })
        const name = uniqueName(imported.name, names())
        return append(name === imported.name ? mdtString : retitle(mdtString, name), name, true)
      },

      keepCopy: () => {
        const route = onScreen()
        const name = uniqueName(route.name, names())
        append(encodeMdtString(routeToLua({ ...route, name })), name, false)
        return name
      },
    }
  }, [doc, slug, mdtIndex, stored, guest, locked])
```

4. Add `listActions,` to the returned object, after `routeList,`.

- [ ] **Step 4: Run the file, then the whole suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx`
Expected: PASS. Then the whole suite with `--reporter=verbose` into the scratchpad, as in Task 3:
every file passes, no new console output.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — expected: exit 0.

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -q -F - <<'EOF'
Create, duplicate, open, delete and add routes in a dungeon's list

The actions MDT's route menu offers (Modules/Sidebar.lua:416-446), on the list
the document now keeps: each new route under a free name, a copy without its
uid, the route above opened after a delete, the last route never deleted. An
import joins the list rather than replacing the route open, and a guest can
keep a copy of the room's route. A session freezes the list, so the shared
document is never swapped out from under the room.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 5: The strings, and the `RouteSwitcher` component

**Files:**
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Create: `src/components/route/RouteSwitcher.tsx`
- Test: `src/components/route/RouteSwitcher.test.tsx`

**Interfaces:**
- Consumes: `RouteEntry` (Task 1).
- Produces, for Task 6: `RouteSwitcher` (default export) with props
  `{ entries: RouteEntry[]; current: string; locked: boolean; onOpenRoute(id: string): void; onCreate(): void; onDuplicate(): void; onRemove(): void }`.
  It renders no positioned wrapper of its own: its list is `absolute inset-x-0 top-full`, placed
  against the parent the panel gives it. Strings used by Task 6: `collab.keepCopy`,
  `collab.copyKept`, `route.routeOfferInSession`.

- [ ] **Step 1: Add every string of the feature**

In `src/lib/i18n/en.ts`, after `'common.delete': 'Delete',` add `'common.cancel': 'Cancel',`.
After `'route.namePlaceholder': 'Route name',` add:

```ts
  'routes.toggle': 'Routes',
  'routes.locked': 'Leave the session to change route',
  'routes.create': '+ New route',
  'routes.duplicate': 'Duplicate',
  'routes.delete': 'Delete…',
  'routes.deleteQuestion': 'Delete “{name}”?',
```

Change these values:

```ts
  'route.routeOffer': 'This link carries a route. Loading it adds it to your routes.',
  'route.declineRoute': 'Not now',
  'collab.invitation': 'Join room {room} — your own routes stay as they are.',
```

After `'route.routeOffer'` add
`'route.routeOfferInSession': 'This link carries a route. Loading it replaces the session’s route, for everyone in it.',`.
After `'collab.leave': 'Leave',` add:

```ts
  'collab.keepCopy': 'Keep a copy',
  'collab.copyKept': '“{name}” added to your routes.',
```

In `src/lib/i18n/fr.ts`, the same keys at the same places:

```ts
  'common.cancel': 'Annuler',
  'routes.toggle': 'Routes',
  'routes.locked': 'Quitte la session pour changer de route',
  'routes.create': '+ Nouvelle route',
  'routes.duplicate': 'Dupliquer',
  'routes.delete': 'Supprimer…',
  'routes.deleteQuestion': 'Supprimer « {name} » ?',
  'route.routeOffer': 'Ce lien contient une route. La charger l’ajoute à tes routes.',
  'route.routeOfferInSession': 'Ce lien contient une route. La charger remplace la route de la session, pour tout le monde.',
  'route.declineRoute': 'Plus tard',
  'collab.invitation': 'Rejoindre le salon {room} — tes routes restent telles quelles.',
  'collab.keepCopy': 'Garder une copie',
  'collab.copyKept': '« {name} » ajoutée à tes routes.',
```

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — expected: exit 0 (the two
dictionaries agree).

- [ ] **Step 2: Write the failing component tests**

Read `src/components/route/PullMenu.test.tsx` first and mirror how it presses outside the menu.
Create `src/components/route/RouteSwitcher.test.tsx`:

```tsx
// ABOUTME: Tests the route list beside the route's name: its entries and actions, the question
// ABOUTME: Delete asks first, closing it, and that a session freezes it.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderEn, renderFr } from '../../test/render'
import RouteSwitcher from './RouteSwitcher'

afterEach(cleanup)

const entries = [
  { id: 'a', name: 'Fortified' },
  { id: 'b', name: 'Tyrannical' },
]

const mount = (over: Partial<React.ComponentProps<typeof RouteSwitcher>> = {}, render: typeof renderEn = renderEn) => {
  const calls = { open: vi.fn(), create: vi.fn(), duplicate: vi.fn(), remove: vi.fn() }
  render(
    <RouteSwitcher
      entries={entries}
      current="b"
      locked={false}
      onOpenRoute={calls.open}
      onCreate={calls.create}
      onDuplicate={calls.duplicate}
      onRemove={calls.remove}
      {...over}
    />,
  )
  return calls
}

const toggle = () => screen.getByRole('button', { name: 'Routes' })
const list = () => screen.getByTestId('route-list')
const openList = () => fireEvent.click(toggle())

describe('The button', () => {
  it('counts the routes', () => {
    mount()
    expect(toggle().textContent).toContain('2')
  })

  it('opens the list, and says so', () => {
    mount()
    expect(screen.queryByTestId('route-list')).toBeNull()
    openList()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(list()).toBeDefined()
  })

  it('is disabled during a session, saying why', () => {
    mount({ locked: true })
    expect((toggle() as HTMLButtonElement).disabled).toBe(true)
    expect(toggle().getAttribute('title')).toBe('Leave the session to change route')
  })
})

describe('The list', () => {
  it('names every route and marks the current one', () => {
    mount()
    openList()
    expect(within(list()).getByRole('button', { name: 'Tyrannical' }).getAttribute('aria-current')).toBe('true')
    expect(within(list()).getByRole('button', { name: 'Fortified' }).getAttribute('aria-current')).toBeNull()
  })

  it('puts focus on its first entry when it opens', () => {
    mount()
    openList()
    expect(document.activeElement).toBe(within(list()).getByRole('button', { name: 'Fortified' }))
  })

  it('opens the route chosen, and closes', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Fortified' }))
    expect(calls.open).toHaveBeenCalledWith('a')
    expect(screen.queryByTestId('route-list')).toBeNull()
  })

  it('starts a new route', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: '+ New route' }))
    expect(calls.create).toHaveBeenCalledOnce()
  })

  it('duplicates the route open', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Duplicate' }))
    expect(calls.duplicate).toHaveBeenCalledOnce()
  })

  it('closes on Escape, handing focus back to its button', () => {
    mount()
    openList()
    fireEvent.keyDown(list(), { key: 'Escape' })
    expect(screen.queryByTestId('route-list')).toBeNull()
    expect(document.activeElement).toBe(toggle())
  })

  it('closes on a press outside it', () => {
    mount()
    openList()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByTestId('route-list')).toBeNull()
  })
})

describe('Deleting', () => {
  it('asks first, naming the route, and deletes on the answer', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete…' }))
    expect(within(list()).getByText('Delete “Tyrannical”?')).toBeDefined()
    expect(calls.remove).not.toHaveBeenCalled()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete' }))
    expect(calls.remove).toHaveBeenCalledOnce()
  })

  it('puts focus on Cancel when it asks, so Enter deletes nothing', () => {
    mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete…' }))
    expect(document.activeElement).toBe(within(list()).getByRole('button', { name: 'Cancel' }))
  })

  it('deletes nothing when the question is cancelled', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete…' }))
    fireEvent.click(within(list()).getByRole('button', { name: 'Cancel' }))
    expect(calls.remove).not.toHaveBeenCalled()
    expect(screen.queryByTestId('route-list')).toBeNull()
  })

  it('is disabled with one route left', () => {
    mount({ entries: [entries[0]], current: 'a' })
    openList()
    expect((within(list()).getByRole('button', { name: 'Delete…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('In French', () => {
  it('speaks French, the route names left as they are', () => {
    mount({}, renderFr)
    openList()
    expect(within(list()).getByRole('button', { name: '+ Nouvelle route' })).toBeDefined()
    fireEvent.click(within(list()).getByRole('button', { name: 'Supprimer…' }))
    expect(within(list()).getByText('Supprimer « Tyrannical » ?')).toBeDefined()
  })
})
```

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteSwitcher.test.tsx`
Expected: FAIL — `Failed to resolve import "./RouteSwitcher"`.

- [ ] **Step 3: Write the component**

Create `src/components/route/RouteSwitcher.tsx`:

```tsx
// ABOUTME: The list of a dungeon's routes, opened from beside the route's name: open another, start a
// ABOUTME: new one, duplicate or delete the current one. Says what was chosen; the route panel acts.

import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n/context'
import type { RouteEntry } from '../../lib/mdt/routeStore'

interface Props {
  entries: RouteEntry[]
  current: string
  /** True during a session: the route on screen is the room's, and is not swapped for another. */
  locked: boolean
  onOpenRoute: (id: string) => void
  onCreate: () => void
  onDuplicate: () => void
  onRemove: () => void
}

const ENTRY_CLASS =
  'block w-full truncate px-3 py-1 text-left text-ink-300 hover:bg-ink-800 hover:text-gold-400 disabled:pointer-events-none disabled:opacity-40'

/**
 * MDT's route list (`Modules/RouteList.lua`) with the entries of its route menu that act on the list
 * (`Modules/Sidebar.lua:416-446`): New, Duplicate and Delete. Rename is the name field beside it.
 *
 * A disclosure, as `PullMenu` is: the button says whether the list is open, and the entries are
 * ordinary buttons reached with Tab. The list is placed against the panel's name row, its nearest
 * positioned ancestor, so it spans the row under it on a desktop and on a phone alike.
 */
export default function RouteSwitcher({
  entries,
  current,
  locked,
  onOpenRoute,
  onCreate,
  onDuplicate,
  onRemove,
}: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  /** Whether *Delete…* was chosen and waits for its answer. */
  const [confirming, setConfirming] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const firstEntry = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  // A session that starts with the list open closes it: nothing in it may be chosen then.
  const shown = open && !locked

  const close = () => {
    setOpen(false)
    setConfirming(false)
  }

  // On opening only: a peer's edit re-renders the panel, and must not pull focus back to the top.
  useEffect(() => {
    if (shown) firstEntry.current?.focus()
  }, [shown])

  // Cancel, not Delete: a question answered with Enter deletes nothing.
  useEffect(() => {
    if (confirming) cancel.current?.focus()
  }, [confirming])

  // As `PullMenu`'s: a press anywhere else closes it, heard in the capture phase because the map's
  // drawing surface and note pins stop their presses from travelling on.
  useEffect(() => {
    if (!shown) return
    const onPress = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPress, true)
    return () => document.removeEventListener('pointerdown', onPress, true)
  }, [shown])

  // The chosen entry unmounts with the list, which would drop focus to the page: it goes back to the button.
  const choose = (act: () => void) => {
    close()
    toggle.current?.focus()
    act()
  }

  const currentName = entries.find((e) => e.id === current)?.name ?? ''

  return (
    <div
      ref={wrapper}
      className="flex"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !shown) return
        // Kept from the page, whose own Escape drops the map's tool and selection.
        e.stopPropagation()
        close()
        toggle.current?.focus()
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-label={t('routes.toggle')}
        aria-expanded={shown}
        disabled={locked}
        title={locked ? t('routes.locked') : t('routes.toggle')}
        onClick={() => (shown ? close() : setOpen(true))}
        className="shrink-0 rounded border border-ink-700 bg-ink-900 px-2 text-xs text-ink-300 tabular-nums hover:border-gold-500 hover:text-gold-400 disabled:opacity-40 disabled:hover:border-ink-700 disabled:hover:text-ink-300"
      >
        {entries.length} ▾
      </button>
      {shown && (
        <div
          data-testid="route-list"
          className="absolute inset-x-0 top-full z-20 mt-1 rounded border border-ink-700 bg-ink-900 py-1 text-xs shadow-lg"
        >
          {entries.map((entry, k) => (
            <button
              key={entry.id}
              ref={k === 0 ? firstEntry : undefined}
              type="button"
              aria-current={entry.id === current ? 'true' : undefined}
              className={ENTRY_CLASS}
              onClick={() => choose(() => onOpenRoute(entry.id))}
            >
              <span aria-hidden="true" className="inline-block w-4 text-gold-400">
                {entry.id === current ? '✓' : ''}
              </span>
              {entry.name}
            </button>
          ))}
          <hr className="my-1 border-ink-700" />
          {confirming ? (
            <div className="px-3 py-1">
              <p className="text-ink-300">{t('routes.deleteQuestion', { name: currentName })}</p>
              <div className="mt-1.5 flex gap-2">
                <button
                  type="button"
                  className="rounded border border-threat-lethal/60 px-2 py-1 text-threat-lethal hover:bg-threat-lethal/10"
                  onClick={() => choose(onRemove)}
                >
                  {t('common.delete')}
                </button>
                <button
                  ref={cancel}
                  type="button"
                  className="rounded border border-ink-700 px-2 py-1 text-ink-400 hover:text-ink-200"
                  onClick={() => choose(() => {})}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" className={ENTRY_CLASS} onClick={() => choose(onCreate)}>
                {t('routes.create')}
              </button>
              <button type="button" className={ENTRY_CLASS} onClick={() => choose(onDuplicate)}>
                {t('routes.duplicate')}
              </button>
              <button
                type="button"
                className={ENTRY_CLASS}
                disabled={entries.length < 2}
                onClick={() => setConfirming(true)}
              >
                {t('routes.delete')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run them and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteSwitcher.test.tsx`
Expected: PASS. Then run `src/components/route/ArrivalDialog.test.tsx` and
`src/components/route/RoutePanel.test.tsx`: the reworded strings break exactly these assertions,
which Task 6 rewrites — `'Keep mine'` (ArrivalDialog.test.tsx:88) and `/set aside/`
(ArrivalDialog.test.tsx:104, RoutePanel.test.tsx:978). Do not fix them here; note them.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — expected: exit 0.

```bash
git add src/lib/i18n/en.ts src/lib/i18n/fr.ts src/components/route/RouteSwitcher.tsx src/components/route/RouteSwitcher.test.tsx
git commit -q -F - <<'EOF'
Add the route list beside the route's name

A button showing how many routes the dungeon holds opens them as a list: open
one, start a new one, duplicate the one open, or delete it after a question
whose focus rests on Cancel. A session disables the button and says why. The
invitation and the shared-link card stop promising to set a route aside or
replace it, since neither happens any more.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 6: Wire the list into the panel, the link card and the page

**Files:**
- Modify: `src/components/route/RoutePanel.tsx` (props, the name row at 316-322, `handleImport`
  229-245, `handleAcceptRoute` 255-271, `CollabSection`)
- Modify: `src/components/route/ArrivalDialog.tsx:134`
- Modify: `src/routes/DungeonPage.tsx` (the hook's destructuring at 159-171, `<RoutePanel` at
  739-763 — nothing else)
- Test: `src/components/route/RoutePanel.test.tsx`, `src/components/route/ArrivalDialog.test.tsx`,
  `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `RouteList`, `RouteListActions` (Tasks 3–4), `RouteSwitcher` and the strings (Task 5).
- Produces: `RoutePanel` props `routeList: RouteList` and `listActions: RouteListActions`.

- [ ] **Step 1: Write the failing tests**

`src/components/route/RoutePanel.test.tsx`:

1. Import `type RouteList, type RouteListActions` beside `CollabState`.
2. Extend `recorder()` so it also returns `listActions`; a list action answers with the route it
   leaves on screen:

```ts
  // A list action answers with the route it leaves on screen: an empty one here.
  const answer = (name: string) => (...args: unknown[]) => {
    log(name)(...args)
    return emptyRoute(SLUG, MDT_INDEX)
  }
  const listActions: RouteListActions = {
    open: answer('open'),
    create: answer('create'),
    duplicate: answer('duplicate'),
    remove: answer('remove'),
    add: answer('add'),
    keepCopy: (...args: unknown[]) => {
      log('keepCopy')(...args)
      return 'Kept route'
    },
  }
  return { calls, actions, listActions }
```

3. Add `const oneRoute: RouteList = { entries: [{ id: 'a', name: 'Test route' }], current: 'a', locked: false }`
   and pass `routeList={oneRoute}` and `listActions={listActions}` in `mount` and in the two
   hand-built panels (`translates a codec error…` and `importForeign`). In those two, the panel is
   offline, so the import now goes to `listActions.add`: move each one's throwing stub from
   `actions.importRoute` to `listActions={{ ...listActions, add: () => { throw … } }}`, keeping the
   thrown error as it is.
4. In `describe('Import', …)`, change 'passes the pasted string to the actions' to expect
   `calls.some((c) => c.startsWith('add('))` and no `importRoute(`, and rename it 'adds a pasted
   route to the list'. Add:

```ts
  it('replaces the shared route with a pasted one during a session, for everyone', () => {
    const { calls } = mount({ collab: { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true } })
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string/), { target: { value: mdt(routeWith(1)) } })
    fireEvent.click(screen.getByText('Import'))
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(true)
    expect(calls.some((c) => c.startsWith('add('))).toBe(false)
  })
```

5. In `describe('An invitation carried by a link', …)` (line 974), the first test becomes
   'names the room and says the reader's routes stay as they are', matching `/stay as they are/i`.
6. Append:

```ts
describe('The route list', () => {
  const twoRoutes: RouteList = {
    entries: [
      { id: 'a', name: 'Test route' },
      { id: 'b', name: 'Other route' },
    ],
    current: 'a',
    locked: false,
  }
  const openList = () => fireEvent.click(screen.getByRole('button', { name: 'Routes' }))

  it('sits beside the name, counting the routes', () => {
    mount({ routeList: twoRoutes })
    expect(screen.getByRole('button', { name: 'Routes' }).textContent).toContain('2')
  })

  it('opens a route chosen from it, on that route’s last pull', () => {
    const { calls, actions, listActions } = recorder()
    const pulls: number[] = []
    mount({
      routeList: twoRoutes,
      actions,
      listActions: { ...listActions, open: (id) => (calls.push(`open("${id}")`), routeWith(3)) },
      onCurrentPullChange: (i) => pulls.push(i),
    })
    openList()
    fireEvent.click(within(screen.getByTestId('route-list')).getByRole('button', { name: 'Other route' }))
    expect(calls).toContain('open("b")')
    expect(pulls).toEqual([2])
  })

  // Scoped to the list: every pull row carries a *Delete* button of its own.
  const inList = (name: string) => within(screen.getByTestId('route-list')).getByRole('button', { name })

  it('creates, duplicates and deletes through the list’s actions', () => {
    const { calls } = mount({ routeList: twoRoutes })
    openList()
    fireEvent.click(inList('+ New route'))
    openList()
    fireEvent.click(inList('Duplicate'))
    openList()
    fireEvent.click(inList('Delete…'))
    fireEvent.click(inList('Delete'))
    expect(calls).toEqual(expect.arrayContaining(['create()', 'duplicate()', 'remove()']))
  })

  it('is frozen during a session', () => {
    mount({ routeList: { ...twoRoutes, locked: true } })
    expect((screen.getByRole('button', { name: 'Routes' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Keeping a copy of the room’s route', () => {
  const asGuest: CollabState = { ...offline, status: 'connected', room: 'ABC123', mode: 'guest', synced: true }

  it('is offered to a guest, and says what it kept', async () => {
    const { calls } = mount({ collab: asGuest })
    fireEvent.click(screen.getByRole('button', { name: 'Keep a copy' }))
    expect(calls).toContain('keepCopy()')
    expect(await screen.findByText('“Kept route” added to your routes.')).toBeDefined()
  })

  it('is not offered to a host, whose route is already its own', () => {
    mount({ collab: { ...asGuest, mode: 'host' } })
    expect(screen.queryByRole('button', { name: 'Keep a copy' })).toBeNull()
  })
})
```

   If `mount` does not yet accept `actions`/`listActions` through `over`, it does once `{...over}`
   comes last, as it already does: an `over.listActions` replaces the recorder's.

7. No panel test accepts a link's route yet. Append:

```ts
describe('A route carried by a link', () => {
  const link = encodeMdtString(routeToLua(routeWith(1)))

  it('joins the list outside a session', () => {
    const { calls } = mount({ pendingRoute: link })
    fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))
    expect(calls.some((c) => c.startsWith('add('))).toBe(true)
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(false)
  })

  it('replaces the shared route during a session, for everyone', () => {
    const { calls } = mount({
      pendingRoute: link,
      collab: { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(true)
    expect(calls.some((c) => c.startsWith('add('))).toBe(false)
  })
})
```

`src/components/route/ArrivalDialog.test.tsx`:

- 'declines without loading': `'Keep mine'` → `'Not now'`.
- 'names the room and warns that the local route is set aside' → 'names the room and says the
  reader's routes stay as they are', matching `/stay as they are/i`.
- Add in `describe('A route carried by a link', …)`:

```ts
  it('says a route loaded outside a session joins the reader’s routes', () => {
    mount({ pendingRoute: 'PAYLOAD' })
    expect(screen.getByRole('dialog').textContent).toMatch(/adds it to your routes/)
  })

  it('says a route loaded during a session replaces the shared one, for everyone', () => {
    mount({ pendingRoute: 'PAYLOAD', collab: connected })
    expect(screen.getByRole('dialog').textContent).toMatch(/replaces the session’s route, for everyone/)
  })
```

`src/routes/DungeonPage.test.tsx` — the real hook behind the real panel:

```ts
describe('The route list', () => {
  it('makes a new route from the route panel and opens it', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'Routes' }))
    fireEvent.click(screen.getByRole('button', { name: '+ New route' }))
    expect(screen.getByDisplayValue('New route 2')).toBeDefined()
  })
})
```

Run the three files: expected FAIL — no `Routes` button in the panel, `add(` never called, the
offer text unchanged in a session, no *Keep a copy*.

- [ ] **Step 2: Write the code**

`src/components/route/RoutePanel.tsx`:

1. Import `RouteSwitcher from './RouteSwitcher'` and
   `import type { CollabState, RouteActions, RouteList, RouteListActions } from '../../lib/mdt/useRouteDoc'`.
2. Add to `Props`, after `actions: RouteActions`:

```ts
  /** The dungeon's routes, and what can be done to the list. */
  routeList: RouteList
  listActions: RouteListActions
```

   and destructure both.
3. Before `handleImport`, add:

```ts
  /**
   * Where an import goes. Outside a session it joins the list and opens, as MDT's does
   * (`Modules/Presets.lua:466-482`). In one, it replaces the shared route, for everyone, as it always
   * has: the list is frozen while the room holds the screen.
   */
  const load = (mdt: string) => (collab.status === 'off' ? listActions.add(mdt) : actions.importRoute(mdt))

  /** A list action, then the opened route's last pull current, as after an import. */
  const runListAction = (act: () => Route) => {
    try {
      const opened = act()
      onCurrentPullChange(Math.max(0, opened.pulls.length - 1))
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }
```

4. In `handleImport` and `handleAcceptRoute`, replace `actions.importRoute(importText)` and
   `actions.importRoute(pendingRoute)` with `load(importText)` and `load(pendingRoute)`. In
   `handleImport`'s comment, replace "is refused by `importRoute` itself" with "is refused by `add`
   and `importRoute` themselves"; keep the rest.
5. Replace the name `<input …/>` (lines 317-322) with:

```tsx
        {/* `relative`: the route list beside the name drops down across this whole row. */}
        <div className="relative flex gap-2">
          <input
            value={route.name}
            onChange={(e) => actions.setName(e.target.value)}
            className="min-w-0 flex-1 rounded border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100 focus:border-gold-500 focus:outline-none"
            placeholder={t('route.namePlaceholder')}
          />
          <RouteSwitcher
            entries={routeList.entries}
            current={routeList.current}
            locked={routeList.locked}
            onOpenRoute={(id) => runListAction(() => listActions.open(id))}
            onCreate={() => runListAction(listActions.create)}
            onDuplicate={() => runListAction(listActions.duplicate)}
            onRemove={() => runListAction(listActions.remove)}
          />
        </div>
```

6. Pass to `<CollabSection`:

```tsx
        onKeepCopy={
          collab.mode === 'guest'
            ? () => {
                try {
                  setMessage({ kind: 'ok', text: t('collab.copyKept', { name: listActions.keepCopy() }) })
                } catch (err) {
                  setMessage({ kind: 'error', text: errorText(err, t, locale) })
                }
              }
            : undefined
        }
```

   In `CollabSection`, add the prop `onKeepCopy?: () => void` (comment: "A guest's way to keep the
   room's route among its own; a host's route already is.") and render, inside the session card,
   after the `<div className="mt-2 flex gap-2">…</div>` of buttons:

```tsx
        {onKeepCopy && (
          <button
            onClick={onKeepCopy}
            className="mt-2 w-full rounded border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:border-gold-500 hover:text-gold-400"
          >
            {t('collab.keepCopy')}
          </button>
        )}
```

`src/components/route/ArrivalDialog.tsx:134`: replace `{t('route.routeOffer')}` with
`{t(collab.status === 'off' ? 'route.routeOffer' : 'route.routeOfferInSession')}`.

`src/routes/DungeonPage.tsx`: add `routeList,` and `listActions,` to the destructuring of
`useRouteDoc(…)` (after `actions,`), and pass `routeList={routeList}` and
`listActions={listActions}` to `<RoutePanel` (after `actions={actions}`). Nothing else in this file.

- [ ] **Step 3: Run the three files, then the whole suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route src/routes/DungeonPage.test.tsx`
Expected: PASS. Then the whole suite with `--reporter=verbose` into the scratchpad: every file
passes, no new console output.

- [ ] **Step 4: Typecheck and build, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` then `npm run build` —
expected: both exit 0.

```bash
git add src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx src/components/route/ArrivalDialog.tsx src/components/route/ArrivalDialog.test.tsx src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx
git commit -q -F - <<'EOF'
Show the route list in the route panel, and import into it

The list sits beside the route's name. Outside a session, a pasted string or a
shared link adds a route instead of replacing the one open, and the link's card
says so; in a session it replaces the shared route, as before, and the card
says that instead. A guest can keep a copy of the room's route among its own.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 7: End-to-end — the list, the migration, a phone, and sessions

**Files:**
- Create: `e2e/routes.spec.ts`
- Modify: `e2e/session.spec.ts:124-147`, `e2e/share.spec.ts`

**Interfaces:**
- Consumes: the UI of Tasks 5–6 — button `Routes`, `data-testid="route-list"`, entries by name,
  `+ New route`, `Duplicate`, `Delete…`, `Delete`, `Keep a copy`, `Not now`; placeholder
  `Route name`; the heading `PULLS · n`.

- [ ] **Step 1: Write the scenarios**

Create `e2e/routes.spec.ts`:

```ts
// ABOUTME: Several routes for one dungeon, in a real browser with real localStorage: the route saved
// ABOUTME: before the list existed is still there, and the list survives a reload, on a phone too.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { firstDungeonSlug } from './fixtures'

const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

/** The list beside the route's name. */
const list = (page: Page) => page.getByTestId('route-list')
const nameField = (page: Page) => page.getByPlaceholder('Route name')

/** A press as the device makes one: a tap on a phone, a click elsewhere. */
const press = (locator: Locator, touch: boolean) => (touch ? locator.tap() : locator.click())

const openList = async (page: Page, touch = false) => {
  await press(page.getByRole('button', { name: 'Routes', exact: true }), touch)
  await expect(list(page)).toBeVisible()
}

test('the route saved before routes had a list is the first of the list', async ({ page }) => {
  const slug = await firstDungeonSlug(page)
  await page.goto(`./#/d/${slug}/route`)
  await nameField(page).fill('SAVED BEFORE')
  await page.getByRole('button', { name: '+ Pull' }).click()
  await expect(page.getByText('PULLS · 2')).toBeVisible()

  // The build before the list kept one route per dungeon, as an MDT string under one key. This build
  // saves the same format, so its string goes back under that key, with everything else forgotten.
  await page.evaluate((slug) => {
    const prefix = `midnight-codex:routes:${slug}:`
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!
    const saved = localStorage.getItem(key)!
    localStorage.clear()
    localStorage.setItem(`midnight-codex:route:${slug}`, saved)
  }, slug)
  await page.reload()

  await expect(nameField(page)).toHaveValue('SAVED BEFORE')
  await expect(page.getByText('PULLS · 2')).toBeVisible()
  await openList(page)
  await expect(list(page).getByRole('button', { name: 'SAVED BEFORE' })).toHaveAttribute('aria-current', 'true')
  expect(await page.evaluate((slug) => localStorage.getItem(`midnight-codex:route:${slug}`), slug)).toBeNull()
})

/** Create, rename, duplicate, switch, delete, then reload and find the list as it was left. */
async function useTheList(page: Page, touch: boolean) {
  const slug = await firstDungeonSlug(page)
  await page.goto(`./#/d/${slug}/route`)
  await nameField(page).fill('First')

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: '+ New route' }), touch)
  await expect(nameField(page)).toHaveValue('New route')
  await nameField(page).fill('Second')
  await press(page.getByRole('button', { name: '+ Pull' }), touch)
  await expect(page.getByText('PULLS · 2')).toBeVisible()

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'Duplicate' }), touch)
  await expect(nameField(page)).toHaveValue('Second 2')
  await expect(page.getByText('PULLS · 2')).toBeVisible()

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'First', exact: true }), touch)
  await expect(nameField(page)).toHaveValue('First')
  await expect(page.getByText('PULLS · 1')).toBeVisible()

  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'Second 2' }), touch)
  await openList(page, touch)
  await press(list(page).getByRole('button', { name: 'Delete…' }), touch)
  await expect(list(page).getByText('Delete “Second 2”?')).toBeVisible()
  await press(list(page).getByRole('button', { name: 'Delete', exact: true }), touch)
  await expect(nameField(page)).toHaveValue('Second')

  await page.reload()
  await expect(nameField(page)).toHaveValue('Second')
  await expect(page.getByText('PULLS · 2')).toBeVisible()
  await openList(page, touch)
  await expect(list(page).getByRole('button', { name: 'First', exact: true })).toBeVisible()
  await expect(list(page).getByRole('button', { name: 'Second', exact: true })).toHaveAttribute('aria-current', 'true')
  await expect(list(page).getByRole('button', { name: 'Second 2' })).toHaveCount(0)
}

test('routes are created, renamed, duplicated, switched and deleted, and outlast a reload', async ({ page }) => {
  await useTheList(page, false)
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the same, by touch, with the list inside the screen', async ({ page }) => {
    await useTheList(page, true)
    // The list spans the name row, so it stays inside a phone's width.
    const box = (await list(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
  })
})
```

`e2e/session.spec.ts`, the test at line 124: rename it 'a local route is untouched by a session
joined, and a kept copy is there after leaving'. After the two assertions that follow
`acceptInvitation` (the room's fresh route on screen), add:

```ts
  await page.getByRole('button', { name: 'Keep a copy' }).click()
  await expect(page.getByText('“New route” added to your routes.')).toBeVisible()
```

and after the final `PULLS · 2` assertion:

```ts
  await page.getByRole('button', { name: 'Routes', exact: true }).click()
  const routes = page.getByTestId('route-list')
  await expect(routes.getByRole('button', { name: 'LOCAL DRAFT' })).toHaveAttribute('aria-current', 'true')
  await expect(routes.getByRole('button', { name: 'New route', exact: true })).toBeVisible()
```

Reword its comment "The room is empty, so its own fresh route replaces the draft" to "The room is
empty, so its own fresh route is on screen in place of the draft".

`e2e/share.spec.ts`: in 'a link declined leaves the local route alone', `'Keep mine'` → `'Not now'`.
In 'a link carries a route into another browser', after `PULLS · 2` in the second browser, add:

```ts
    // Added beside the route the second browser had, not over it.
    await second.getByRole('button', { name: 'Routes', exact: true }).click()
    await expect(second.getByTestId('route-list').getByRole('button', { name: 'New route', exact: true })).toBeVisible()
    await expect(second.getByTestId('route-list').getByRole('button', { name: 'New route 2' })).toHaveAttribute('aria-current', 'true')
```

On a phone, `/route` opens with the panel in front: `e2e/layout.spec.ts:136-141` has to tap *Map*
in the `Show` group to bring the map forward. If a phone step finds the panel's controls hidden,
read that file for how the `Show` group switches what is in front, and tap *Route* first.

- [ ] **Step 2: Watch the new scenarios fail on the build before Task 5**

The suite runs the production build, so prove each scenario can fail: run it once against the
commit before Task 5 (`git stash` is shared between worktrees — never use it; instead check the
assertion by temporarily breaking it, e.g. expect `'SAVED BEFORE X'`, run, see it fail, restore).
Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/routes.spec.ts`
Expected after restoring: PASS, 3 tests.

- [ ] **Step 3: Run the whole end-to-end suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > "C:/Users/damien/AppData/Local/Temp/claude/s/779726541762/scratchpad/e2e.txt" 2>&1`
(in the background: it builds and starts two servers). Expected: every test passes. The relay's
occasional `Uncaught Error: internal error` line is known and documented
(`.claude/skills/testing/SKILL.md`, "The suite's own output is not pristine"); anything else is
yours.

- [ ] **Step 4: Commit**

```bash
git add e2e/routes.spec.ts e2e/session.spec.ts e2e/share.spec.ts
git commit -q -F - <<'EOF'
Cover the route list end to end, from today's storage and on a phone

A real browser starts from the single key the previous build saved and finds
it as the first route of the list; a list of routes is built, switched, pruned
and found again after a reload, by mouse and by touch; a guest keeps a copy of
the room's route; and a shared link adds its route beside the reader's own.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 8: Documentation, and the whole verification

**Files:**
- Modify: `README.md` (the Routes section, 197-242, and the session paragraph, 265-268)
- Modify: `.claude/skills/testing/SKILL.md` (the coverage table, 36-39, and the suite list, 165-166)

- [ ] **Step 1: The README**

In `## Routes`, make the bullet list start with:

```md
- keep **several routes** for each dungeon, as MDT does: the button beside the route's name lists
  them, opens one, starts a new one, duplicates the one open or deletes it, after asking;
```

and change the import bullet to:

```md
- paste an MDT string to import it as a new route (current `!~MDT2~` and legacy `!` formats); a
  link carrying a route adds it the same way, beside yours;
```

Replace the paragraph "The current route is saved to `localStorage`, …" with:

```md
Every route is saved to `localStorage`, each under its own key, encoded as an MDT string — that
format already carries everything, drawings and notes included, so what an imported route drew comes
back out on re-export whether you touched it or not. A route saved before the list existed is the
first route of the list.
```

Replace the paragraph "Joining sets your local route aside …" with:

```md
Joining leaves your own routes as they are: the room's route is saved nowhere on your side, and
leaving opens again the route you had open — or the next time you open the dungeon, if you closed
the tab first. *Keep a copy* adds the room's route to your routes. A host's document *is* the room:
everyone's edits are saved to the host's route, there and after everyone else leaves. While a
session is open the route list stays as it is, and an import replaces the shared route, for
everyone.
```

- [ ] **Step 2: The testing skill**

In the coverage table's Unit row, add `mdt/routeStore` after `mdt/useRouteDoc`. In the
Integration row, add `RouteSwitcher` after `PullMenu`. In the End-to-end row, before "— plus one
smoke test", add: "; the route a dungeon had before the route list, stored as the previous build
stored it, found as the list's first route; routes created, renamed, duplicated, switched to and
deleted, and the list found again after a reload, by mouse and by touch on a phone, inside the
phone's width; a guest keeping a copy of the room's route and finding it after leaving; a shared
link adding its route beside the reader's own". Replace "a local route set aside on joining and
handed back on leaving" with "a local route untouched by a session joined, and opened again on
leaving". In "The end-to-end suite", add `e2e/routes.spec.ts` to the file list, in alphabetical
order.

- [ ] **Step 3: Verify everything**

Run each, reading the output rather than trusting the exit code:

1. `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — exit 0, no output.
2. `export PATH="/c/Program Files/nodejs:$PATH"; npm test -- --reporter=verbose > "C:/Users/damien/AppData/Local/Temp/claude/s/779726541762/scratchpad/final-unit.txt" 2>&1`
   — every test passes; no `stderr`, warning or error line in the file.
3. `export PATH="/c/Program Files/nodejs:$PATH"; npm run build` — exit 0.
4. The end-to-end suite, as in Task 7 Step 3 — every test passes.

- [ ] **Step 4: Commit**

```bash
git add README.md .claude/skills/testing/SKILL.md
git commit -q -F - <<'EOF'
Document several routes per dungeon

The README now says a dungeon keeps several routes, that an import or a link
adds one, how the route saved before the list survives, and what a session
does and no longer does to a reader's routes. The testing skill lists the new
store, component and scenarios.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```
