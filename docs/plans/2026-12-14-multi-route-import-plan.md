# MDT's multi-route strings — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a string MDT exported with several routes imports through a list to tick, every route
joining its own dungeon's list, with *Replace* offered where a route's `uid` matches one already
stored; a single route of this page's dungeon that matches nothing imports exactly as before.

**Architecture:** `routeBatch.ts` reads any MDT string into one entry per route, each with an MDT
string of its own. `routeStore.ts` looks matches up and writes a whole import across dungeons in one
call. `useRouteDoc` exposes it as `listActions.importRoutes`, which reopens the page's route when the
page's dungeon received one. `RoutePanel` decides between today's direct import, the new
`RouteImportDialog`, and a refusal in a session, then reports through `ImportReport`.

**Tech Stack:** React 19, TypeScript, Vite, Vitest 4 (jsdom for components and `localStorage`),
Playwright for end-to-end, Y.js for the route document.

**Spec:** `docs/plans/2026-12-14-multi-route-import-design.md`. Read it first; this plan argues from
it.

## Global Constraints

- Every code file starts with two `// ABOUTME: ` lines saying what it does.
- English for code, comments, commits and developer-facing errors. Every UI string goes into both
  `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts` in the same commit; `npm run typecheck` fails on a
  key missing from either. French says "string" for an MDT string and uses « » quotes, as `fr.ts`
  already does.
- TDD: each test is watched failing before the code that makes it pass.
- No mocks. Tests read real generated data and real fixtures. `RoutePanel`'s tests pass a recorder
  for `actions`/`listActions` (`RoutePanel.test.tsx:35-69`), as they already do.
- Test output must be pristine. `npx vitest run --reporter=verbose <files>` shows the console output
  of passing tests too.
- Component test files carry `// @vitest-environment jsdom` and their own `afterEach(cleanup)`, and
  mount through `renderEn` / `renderFr` from `src/test/render.tsx`.
- An `MdtUserError`'s code is asserted by catching it, as `codec.test.ts:218-233` does, not with a
  matcher passed to `toThrow`.
- `src/lib/` files the `codexData` plugin reaches run in Node: no `import.meta.glob`, no virtual
  module, no `import.meta.env` at module scope. `routeBatch.ts` imports only `./errors`, `./route`
  and `./string`.
- There is no ESLint in this repository: write no `eslint-disable` comment. An effect that leaves a
  dependency out says why in a comment, as `ArrivalDialog.tsx:64-71` does.
- Commits: imperative subject, no `feat:` prefix, the body says why; stage files by name; end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`.
- Do not touch `actions` in `useRouteDoc.ts`, `ObjectToolbar.tsx`, `ObjectLayer.tsx` or
  `DungeonPage.tsx`'s `onMoveObject`: a parallel branch (#92) is changing them.
- Shell on this machine: prefix node, npm and npx commands with
  `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied. A scratch file goes in the
  session's scratchpad, never the repository; one under `.superpowers/` must not be named
  `*.test.*` or `*.spec.*`, or `npm test` collects it.
- One unit file runs with `npx vitest run --project app <path>`. `scripts/*.test.mjs` belong to the
  `app` project too.

## Order

Task 1 needs Damien's export. Task 5 depends on nothing and may go first while it is awaited;
every other task follows Task 1, since Task 2's tests on the real batch would be skipped rather
than watched failing.

## File structure

| File | Responsibility |
| --- | --- |
| `scripts/fixture-patch.mjs` (new) | Rewrites every byte-string value after a key in CBOR: the anonymiser's logic, testable |
| `scripts/patch-fixture-name.mjs` | The anonymiser's command line, now patching every occurrence |
| `src/lib/mdt/__fixtures__/real-export-batch.txt` (new) | Damien's in-game batch export, anonymised |
| `src/lib/mdt/routeBatch.ts` (new) | `decodeRoutes`: one entry per route a string carries |
| `src/lib/mdt/route.ts` | Exports `slugForMdtIndex` and `IMPORTED_ROUTE_NAME` for `routeBatch.ts` |
| `src/lib/mdt/errors.ts` | Codes `batchTooNew`, `batchEmpty`, `batchInSession` |
| `src/lib/mdt/routeStore.ts` | `routeInfo`, `uid` on entries, `findMatch`, `findStoredMatch`, `dropUid`, `importRoutes` |
| `src/lib/mdt/useRouteDoc.ts` | `listActions.importRoutes` |
| `src/components/route/DialogFrame.tsx` (new) | The centred dialog's frame, out of `ArrivalDialog` |
| `src/components/route/RouteImportDialog.tsx` (new) | The list to tick |
| `src/components/route/ImportReport.tsx` (new) | What an import through the list did, with links |
| `src/components/route/RoutePanel.tsx` | Chooses the path, shows the list, reports |
| `e2e/batch.spec.ts` (new) | The real batch, end to end |

---

### Task 1: The batch fixture and an anonymiser that patches every route

**Blocked on Damien's export.** Damien saves the string MDT's *Multiple Routes* export produced,
alone on one line, as `src/lib/mdt/__fixtures__/real-export-batch.txt`, and says which dungeon each
route is for and how many pulls each has, in the order MDT listed them.

**Files:**
- Create: `scripts/fixture-patch.mjs`
- Create: `scripts/fixture-patch.test.mjs`
- Modify: `scripts/patch-fixture-name.mjs`
- Add: `src/lib/mdt/__fixtures__/real-export-batch.txt`
- Modify: `src/lib/mdt/__fixtures__/README.md`

**Interfaces:**
- Produces: `patchStrings(buffer: Buffer, key: string, replacement: (n: number, count: number) => string): { buffer: Buffer; replaced: string[] }`
  and `byteStringHeader(length: number): Buffer`, from `scripts/fixture-patch.mjs`. The fixture's
  route names: `batch route 1`, `batch route 2`, … in the string's order.

Facts this task rests on, measured on the three committed fixtures: each carries the key `text`
once (the route's name, `$.text`) and `name` and `realm` once each (inside `$.createdBy`). A note's
text is positional (`objects[i].d[5]`, `objects.ts:101`), never under a `text` key, so patching every
occurrence of `text` touches route names only. MDT's export gives each route a `uid`, an
`addonVersion` and, when the author is known, a `createdBy = { name, realm, classIdx }`
(`Modules/RouteBatch.lua:136-144`, `Modules/Presets.lua:33-48`).

- [ ] **Step 1: Write the failing tests**

`scripts/fixture-patch.test.mjs`:

```js
// ABOUTME: Tests the fixture anonymiser's byte surgery: every occurrence of a key rewritten, the rest
// ABOUTME: of MDT's bytes untouched, and the committed fixtures unchanged by a second pass.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pako from 'pako'
import { describe, expect, it } from 'vitest'
import { decodeCbor, encodeCbor } from '../src/lib/mdt/cbor'
import { patchStrings } from './fixture-patch.mjs'

const PREFIX = '!~MDT2~'
const FIXTURES = fileURLToPath(new URL('../src/lib/mdt/__fixtures__/', import.meta.url))

/** A fixture's decompressed CBOR, or null when the file is absent. */
function cborOf(file) {
  const at = path.join(FIXTURES, file)
  if (!fs.existsSync(at)) return null
  const raw = fs.readFileSync(at, 'utf8').trim()
  return Buffer.from(pako.inflateRaw(Buffer.from(raw.slice(PREFIX.length), 'base64')))
}

const lua = (...entries) => new Map(entries)

describe('patchStrings', () => {
  it('rewrites the value after every occurrence of the key, numbering them', () => {
    const route = (text, name) => lua(['text', text], ['createdBy', lua(['name', name], ['realm', 'Somewhere'])])
    const cbor = Buffer.from(encodeCbor(lua(['routeBatch', 1], ['routes', lua([1, route('Mine', 'Me')], [2, route('Yours', 'You')])])))
    const texts = patchStrings(cbor, 'text', (n, count) => `batch route ${n} of ${count}`)
    const names = patchStrings(texts.buffer, 'name', () => 'Anon')
    expect(texts.replaced).toEqual(['Mine', 'Yours'])
    expect(names.replaced).toEqual(['Me', 'You'])
    const routes = decodeCbor(names.buffer).get('routes')
    expect(routes.get(1).get('text')).toBe('batch route 1 of 2')
    expect(routes.get(2).get('text')).toBe('batch route 2 of 2')
    expect(routes.get(2).get('createdBy').get('name')).toBe('Anon')
    expect(routes.get(2).get('createdBy').get('realm')).toBe('Somewhere')
  })

  it('returns the buffer unchanged when the key is absent', () => {
    const cbor = Buffer.from(encodeCbor(lua(['text', 'Mine'])))
    const { buffer, replaced } = patchStrings(cbor, 'realm', () => 'Anon')
    expect(replaced).toEqual([])
    expect(buffer.equals(cbor)).toBe(true)
  })

  // A second pass with the values a fixture already carries must give back the very bytes committed:
  // the rewrite reproduces what the single-occurrence script wrote.
  for (const [file, name] of [
    ['real-export.txt', 'weekly route'],
    ['real-export-strokes.txt', 'weekly route'],
    ['real-export-markers.txt', 'marked route'],
  ]) {
    const cbor = cborOf(file)
    const run = cbor ? it : it.skip
    run(`leaves ${file} as committed when patched with its own values`, () => {
      let out = patchStrings(cbor, 'text', () => name).buffer
      out = patchStrings(out, 'name', () => 'Anon').buffer
      out = patchStrings(out, 'realm', () => 'Anon').buffer
      expect(out.equals(cbor)).toBe(true)
    })
  }

  const batch = cborOf('real-export-batch.txt')
  const runBatch = batch ? it : it.skip
  runBatch('finds the batch anonymised: one numbered name per route, and no author left', () => {
    const texts = patchStrings(batch, 'text', (n) => `batch route ${n}`)
    expect(texts.replaced.length).toBeGreaterThan(1)
    expect(texts.replaced).toEqual(texts.replaced.map((_, i) => `batch route ${i + 1}`))
    expect(texts.buffer.equals(batch)).toBe(true)
    for (const key of ['name', 'realm']) {
      expect(patchStrings(batch, key, () => 'Anon').replaced.every((v) => v === 'Anon')).toBe(true)
    }
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app scripts/fixture-patch.test.mjs`
Expected: FAIL, the import of `./fixture-patch.mjs` does not resolve.

- [ ] **Step 3: Write `scripts/fixture-patch.mjs`**

```js
// ABOUTME: Rewrites the byte-string value after every occurrence of a key inside MDT's CBOR, in place:
// ABOUTME: the surgical anonymisation the export fixtures need, apart from the script so it can be tested.

/** CBOR header for a byte string (major 2), the way the game emits them. */
export function byteStringHeader(length) {
  if (length < 24) return Buffer.from([0x40 | length])
  if (length < 0x100) return Buffer.from([0x58, length])
  if (length < 0x10000) return Buffer.from([0x59, length >> 8, length & 0xff])
  throw new Error('string too long for this patch')
}

/**
 * Replaces the byte-string value after every occurrence of `key`'s bytes in `buffer`.
 * `replacement(n, count)` gives the value for the n-th occurrence, counted from 1, of `count`. Returns
 * the patched buffer and the values replaced, in order. Every other byte stays the one the game wrote:
 * decoding and re-encoding with our own encoder would make the codec tests compare our code to itself.
 */
export function patchStrings(buffer, key, replacement) {
  const keyBytes = Buffer.concat([byteStringHeader(key.length), Buffer.from(key, 'utf8')])
  const found = []
  for (let at = buffer.indexOf(keyBytes); at !== -1; at = buffer.indexOf(keyBytes, at + keyBytes.length)) {
    found.push(at)
  }
  const replaced = []
  let out = buffer
  // From the last occurrence back, so that a value changing length never moves one still to patch.
  for (let i = found.length - 1; i >= 0; i--) {
    const valueAt = found[i] + keyBytes.length
    const head = out[valueAt]
    if (head >> 5 !== 2) throw new Error(`the '${key}' value is not a byte string (major ${head >> 5})`)
    let oldLength = head & 0x1f
    let valueStart = valueAt + 1
    if (oldLength === 24) {
      oldLength = out[valueAt + 1]
      valueStart = valueAt + 2
    } else if (oldLength > 24) {
      throw new Error('string length not handled by this patch')
    }
    replaced.unshift(out.subarray(valueStart, valueStart + oldLength).toString('utf8'))
    const bytes = Buffer.from(replacement(i + 1, found.length), 'utf8')
    out = Buffer.concat([out.subarray(0, valueAt), byteStringHeader(bytes.length), bytes, out.subarray(valueStart + oldLength)])
  }
  return { buffer: out, replaced }
}
```

- [ ] **Step 4: Rewrite `scripts/patch-fixture-name.mjs` on it**

Keep its ABOUTME lines, its imports, its constants (`NEW_NAME`, `FIXTURE`, `ANON`, `PREFIX`, lines
26-29) and its doc comment. Add `import { patchStrings } from './fixture-patch.mjs'` beside the other
imports. In the doc comment, say that every occurrence is patched, and that a batch's routes are
named `<name> 1`, `<name> 2`, … in the string's order while a single route keeps `<name>`. Remove
`byteStringHeader` (lines 32-37) and `patchStringValue` (lines 46-79), and replace the main flow
(lines 81-95) with:

```js
const raw = fs.readFileSync(FIXTURE, 'utf8').trim()
const original = Buffer.from(pako.inflateRaw(Buffer.from(raw.slice(PREFIX.length), 'base64')))

/** One route keeps the name given; a batch's routes are numbered in the string's order. */
const routeName = (n, count) => (count === 1 ? NEW_NAME : `${NEW_NAME} ${n}`)

let patched = original
for (const [key, replacement, required] of [
  ['text', routeName, true],
  ['name', () => ANON, false],
  ['realm', () => ANON, false],
]) {
  const { buffer, replaced } = patchStrings(patched, key, replacement)
  if (replaced.length === 0) {
    if (required) throw new Error(`no '${key}' field found in the fixture`)
    console.log(`no '${key}' field in this fixture, left untouched`)
  }
  replaced.forEach((old, i) => console.log(`'${key}' ${i + 1}/${replaced.length}: "${old}" -> "${replacement(i + 1, replaced.length)}"`))
  patched = buffer
}

fs.writeFileSync(FIXTURE, `${PREFIX}${Buffer.from(pako.deflateRaw(patched)).toString('base64')}\n`, 'utf8')

console.log(`${original.length} bytes originally, ${patched.length} after the patch`)
```

- [ ] **Step 5: Run the tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app scripts/fixture-patch.test.mjs`
Expected: PASS; the batch test skipped until Step 7.

- [ ] **Step 6: Anonymise Damien's export**

Copy it outside the repository first, so a failed patch can be retried:
`cp src/lib/mdt/__fixtures__/real-export-batch.txt "C:/Users/damien/AppData/Local/Temp/claude/s/798232298359/scratchpad/real-export-batch.raw.txt"`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; node scripts/patch-fixture-name.mjs "batch route" src/lib/mdt/__fixtures__/real-export-batch.txt`
Expected: one `'text'` line per route, whose old values are the route names MDT's list showed and
whose count is the number of routes Damien exported; at most as many `'name'` and `'realm'` lines.
A `'text'` count that differs from the route count means the key occurs outside the routes' names:
stop and report it, since the patch then rewrote more than identifying bytes.

Then compare the two tables, as the design asks: with the identifying fields taken out of both,
the original and the patched batch must be the same. From the worktree's root, so `pako` and the
`.ts` import resolve (plain node strips the types, as `scripts/card-audit.mjs` relies on):

```bash
export PATH="/c/Program Files/nodejs:$PATH"; node --input-type=module -e "
import fs from 'node:fs'
import pako from 'pako'
import { decodeCbor, luaToJs } from './src/lib/mdt/cbor.ts'
const read = (file) => luaToJs(decodeCbor(pako.inflateRaw(Buffer.from(fs.readFileSync(file, 'utf8').trim().slice(7), 'base64'))))
const strip = (batch) => {
  for (const route of Object.values(batch.routes)) {
    delete route.text
    if (route.createdBy) { delete route.createdBy.name; delete route.createdBy.realm }
  }
  return JSON.stringify(batch)
}
console.log(strip(read(process.argv[1])) === strip(read(process.argv[2])) ? 'only the identifying fields differ' : 'OTHER FIELDS DIFFER')
" "C:/Users/damien/AppData/Local/Temp/claude/s/798232298359/scratchpad/real-export-batch.raw.txt" src/lib/mdt/__fixtures__/real-export-batch.txt
```

Expected: `only the identifying fields differ`. Anything else: stop and report it.

Last, confirm the original never reaches git: `git status --short src/lib/mdt/__fixtures__/` lists
only `real-export-batch.txt`, and the scratchpad copy stays outside the repository.

- [ ] **Step 7: Run the tests again, the batch test included**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose scripts/fixture-patch.test.mjs`
Expected: PASS, nothing skipped, no console output.

- [ ] **Step 8: Record the fixture in `src/lib/mdt/__fixtures__/README.md`**

Name the file in the opening sentence beside the other three, and add a paragraph after the markers
one. Read the MDT version from the routes' own `addonVersion`
(`node -e` with pako, or the decoded table in a vitest scratch run), and fill the routes from what
Damien reported:

```markdown
`real-export-batch.txt` exists because the others each carry one route: it is a string of MDT's
*Multiple Routes* export (`Modules/RouteBatch.lua:146-154`), `{ routeBatch = 1, routes = { … } }`,
exported from MDT <addonVersion>. It is the fixture behind `routeBatch.test.ts` and
`e2e/batch.spec.ts`.

- Routes, in the string's order: `batch route 1` (<dungeon>, <n> pulls), `batch route 2` (…), … as
  Damien exported them.
- Every route carries a `uid`, as MDT's export gives each one (`RouteBatch.lua:136-139`).
```

In the "Every fixture has been anonymized" section, add: "A batch holds one `text` and one
`createdBy` per route; every one of them was rewritten, the names numbered in the string's order."

- [ ] **Step 9: Commit**

```bash
git add scripts/fixture-patch.mjs scripts/fixture-patch.test.mjs scripts/patch-fixture-name.mjs src/lib/mdt/__fixtures__/real-export-batch.txt src/lib/mdt/__fixtures__/README.md
git commit -F- <<'EOF'
Add a real batch export, anonymised route by route

A string from MDT's Multiple Routes export carries one name and one
author per route, and the anonymiser only rewrote the first of each.
Its byte surgery moves to its own module, patches every occurrence and
numbers a batch's routes; a second pass over the committed fixtures
gives back their bytes unchanged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: Reading a string into one entry per route

**Files:**
- Create: `src/lib/mdt/routeBatch.ts`
- Create: `src/lib/mdt/routeBatch.test.ts`
- Modify: `src/lib/mdt/route.ts:64` (export `slugForMdtIndex`), `src/lib/mdt/route.ts:136` (`IMPORTED_ROUTE_NAME`)
- Modify: `src/lib/mdt/errors.ts`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (after `mdtError.wrongDungeon`)

**Interfaces:**
- Consumes: the fixture of Task 1 and its recorded facts.
- Produces, from `src/lib/mdt/routeBatch.ts`:

```ts
export const BATCH_VERSION = 1
export interface IncomingRoute {
  mdt: string
  name: string
  uid?: string
  mdtIndex: number
  slug: string | null
  pulls: number
}
/** A route of a dungeon the codex carries: the only kind an import can write. */
export type CoveredRoute = IncomingRoute & { slug: string }
export interface IncomingRoutes {
  batch: boolean
  routes: IncomingRoute[]
}
export function decodeRoutes(input: string): IncomingRoutes
```

and `MdtErrorCode` gains `'batchTooNew' | 'batchEmpty' | 'batchInSession'`, each with a sentence
under `mdtError.<code>` in both dictionaries.

- [ ] **Step 1: Write the failing tests**

`src/lib/mdt/routeBatch.test.ts`. `BATCH_FACTS` is the list Task 1 recorded in
`__fixtures__/README.md`: one `{ name, slug, pulls }` per route, in the string's order. Write those
values; the two below only show the shape.

```ts
// ABOUTME: Tests reading an MDT string into one entry per route, on a real batch exported from MDT.
// ABOUTME: The wrappers built here cover only what MDT's own export dialog cannot produce.

import fs from 'node:fs'
import path from 'node:path'
import pako from 'pako'
import { describe, expect, it } from 'vitest'
import { encodeCbor, type LuaTable, type LuaValue } from './cbor'
import { MdtUserError } from './errors'
import { luaToRoute } from './route'
import { decodeRoutes } from './routeBatch'
import { decodeMdtString, encodeMdtString } from './string'

const read = (file: string) => {
  const at = path.join(__dirname, '__fixtures__', file)
  return fs.existsSync(at) ? fs.readFileSync(at, 'utf8').trim() : ''
}
const batch = read('real-export-batch.txt')
const single = read('real-export.txt')
const runBatch = batch ? it : it.skip
const runSingle = single ? it : it.skip

/** What `__fixtures__/README.md` records the batch to carry, in the string's order. */
const BATCH_FACTS = [
  { name: 'batch route 1', slug: '<from the README>', pulls: 0 },
  { name: 'batch route 2', slug: '<from the README>', pulls: 0 },
]

/** The CBOR MDT wrote, out of an MDT2 string with a raw deflate stream. */
const cborOf = (mdt: string) =>
  Buffer.from(pako.inflateRaw(Buffer.from(mdt.trim().slice('!~MDT2~'.length), 'base64')))

/** The code of the `MdtUserError` a call throws. */
function codeOf(call: () => unknown): string {
  try {
    call()
  } catch (err) {
    return err instanceof MdtUserError ? err.code : `not an MdtUserError: ${String(err)}`
  }
  return 'nothing thrown'
}

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)
/** The fixture's own route tables, to wrap as MDT's export dialog never would. */
const fixtureRoutes = (): LuaTable[] => {
  const routes = asTable(decodeMdtString(batch).table.get('routes'))!
  return [...routes.values()].map((r) => asTable(r)!)
}
const wrap = (routeBatch: LuaValue, ...routes: LuaValue[]) =>
  encodeMdtString(
    new Map<string | number, LuaValue>([
      ['routeBatch', routeBatch],
      ['routes', new Map(routes.map((r, i) => [i + 1, r]))],
    ]),
  )

describe('A batch exported from MDT', () => {
  runBatch('re-encodes byte for byte identical to the game’s', () => {
    // What makes the next test mean something: our encoder writes a route as MDT wrote it.
    expect(Buffer.from(encodeCbor(decodeMdtString(batch).table)).equals(cborOf(batch))).toBe(true)
  })

  runBatch('gives each route a string of its own whose bytes are the ones MDT wrote for it', () => {
    const whole = cborOf(batch)
    for (const route of decodeRoutes(batch).routes) {
      // Found verbatim inside the batch: MDT's bytes, not our encoder compared with itself.
      expect(whole.indexOf(cborOf(route.mdt))).toBeGreaterThan(-1)
      expect(luaToRoute(decodeMdtString(route.mdt).table).name).toBe(route.name)
    }
  })

  runBatch('reads every route, in the string’s order', () => {
    const read = decodeRoutes(batch)
    expect(read.batch).toBe(true)
    expect(read.routes.map(({ name, slug, pulls }) => ({ name, slug, pulls }))).toEqual(BATCH_FACTS)
    // MDT gives every exported route a uid (`Modules/RouteBatch.lua:136-139`).
    for (const route of read.routes) expect(route.uid).toMatch(/^.{11}$/)
  })
})

describe('A single route', () => {
  runSingle('reads as one route whose string is the one pasted', () => {
    const read = decodeRoutes(single)
    expect(read.batch).toBe(false)
    expect(read.routes).toHaveLength(1)
    expect(read.routes[0]).toMatchObject({ mdt: single, name: 'weekly route', pulls: 15 })
  })

  it('keeps today’s refusal of a preset without a value', () => {
    expect(codeOf(() => decodeRoutes(encodeMdtString(new Map([['text', 'x']]))))).toBe('noValue')
  })
})

describe('What MDT’s export dialog never writes', () => {
  runBatch('refuses a newer batch format, as MDT does', () => {
    expect(codeOf(() => decodeRoutes(wrap(2, fixtureRoutes()[0])))).toBe('batchTooNew')
  })

  runBatch('refuses a batch marker that is not a number', () => {
    expect(codeOf(() => decodeRoutes(wrap('1', fixtureRoutes()[0])))).toBe('batchTooNew')
  })

  it('refuses a batch holding no route', () => {
    expect(codeOf(() => decodeRoutes(wrap(1, new Map([['text', 'no value']]))))).toBe('batchEmpty')
  })

  runBatch('drops an entry that is no route, as MDT drops an invalid shape', () => {
    const [first] = fixtureRoutes()
    const read = decodeRoutes(wrap(1, new Map([['text', 'no value']]), first))
    expect(read.routes.map((r) => r.name)).toEqual([BATCH_FACTS[0].name])
  })

  runBatch('keeps the first of two routes sharing a uid, as MDT’s list does', () => {
    const [first] = fixtureRoutes()
    const twin = new Map(first)
    twin.set('text', 'twin')
    expect(decodeRoutes(wrap(1, first, twin)).routes.map((r) => r.name)).toEqual([BATCH_FACTS[0].name])
  })

  runBatch('lists a route of a dungeon the codex does not carry, with no slug', () => {
    const [first] = fixtureRoutes()
    const value = new Map(asTable(first.get('value'))!)
    value.set('currentDungeonIdx', 9999)
    const elsewhere = new Map(first)
    elsewhere.set('value', value)
    const [route] = decodeRoutes(wrap(1, elsewhere)).routes
    expect(route).toMatchObject({ slug: null, mdtIndex: 9999, name: BATCH_FACTS[0].name, pulls: BATCH_FACTS[0].pulls })
  })
})
```

The single fixture's facts (`weekly route`, 15 pulls) are the ones `codec.test.ts:383-396` already
asserts.

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeBatch.test.ts`
Expected: FAIL, `./routeBatch` does not resolve.

- [ ] **Step 3: Add the error codes and their sentences**

`src/lib/mdt/errors.ts`: extend the `MdtErrorCode` union with `'batchTooNew' | 'batchEmpty' |
'batchInSession'`, and in its doc comment, where it counts the codes, stop counting ("These are
different…") and add:

```ts
 * `batchTooNew` and `batchEmpty` are MDT's own refusals of a multi-route string
 * (`Modules/RouteBatch.lua:161-176`). `batchInSession` is ours: a session shares one route, so a
 * string carrying several is refused there.
```

`src/lib/i18n/en.ts`, after `'mdtError.wrongDungeon'`:

```ts
  'mdtError.batchTooNew': 'This string comes from a newer version of MDT than this codex can read.',
  'mdtError.batchEmpty': 'This string holds no route.',
  'mdtError.batchInSession':
    'This string carries several routes. In a session, an import replaces the shared route with a single route: leave the session to import them into your lists.',
```

`src/lib/i18n/fr.ts`, after `'mdtError.wrongDungeon'`:

```ts
  'mdtError.batchTooNew': 'Cette string vient d’une version de MDT plus récente que ce que ce codex sait lire.',
  'mdtError.batchEmpty': 'Cette string ne contient aucune route.',
  'mdtError.batchInSession':
    'Cette string contient plusieurs routes. En session, un import remplace la route partagée par une seule route : quitte la session pour les importer dans tes listes.',
```

- [ ] **Step 4: Export what `routeBatch.ts` reuses from `route.ts`**

In `src/lib/mdt/route.ts`, line 64 becomes
`export const slugForMdtIndex = (idx: number) => dungeonList.find((d) => d.mdtIndex === idx)?.slug`.
Above `luaToRoute`, add:

```ts
/** The name a preset without a `text` is given. */
export const IMPORTED_ROUTE_NAME = 'Imported route'
```

and line 136 becomes `name: typeof name === 'string' ? name : IMPORTED_ROUTE_NAME,`.

- [ ] **Step 5: Write `src/lib/mdt/routeBatch.ts`**

```ts
// ABOUTME: Reads an MDT string that may carry several routes, as MDT's Modules/RouteBatch.lua writes
// ABOUTME: them, into one entry per route, each with an MDT string of its own.

import type { LuaTable, LuaValue } from './cbor'
import { MdtUserError } from './errors'
import { IMPORTED_ROUTE_NAME, luaToRoute, slugForMdtIndex } from './route'
import { decodeMdtString, encodeMdtString, type DecodedMdt } from './string'

/** The batch format this app reads: MDT's `BATCH_VERSION` (`Modules/RouteBatch.lua:7`). */
export const BATCH_VERSION = 1

/** One route a string carries, as the import list shows it. */
export interface IncomingRoute {
  /** Its own MDT string: the pasted string itself for a single route, re-encoded from the batch otherwise. */
  mdt: string
  name: string
  uid?: string
  mdtIndex: number
  /** Null for a dungeon this codex does not carry. */
  slug: string | null
  pulls: number
}

/** A route of a dungeon the codex carries: the only kind an import can write. */
export type CoveredRoute = IncomingRoute & { slug: string }

export interface IncomingRoutes {
  /** Whether the string was MDT's multi-route wrapper, even around one route. */
  batch: boolean
  routes: IncomingRoute[]
}

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

/** A batch entry as an incoming route, or null when it is no route: it has no `value` table. */
function entryOf(table: LuaTable, deflate: DecodedMdt['deflate']): IncomingRoute | null {
  const value = asTable(table.get('value'))
  if (!value) return null
  const mdt = encodeMdtString(table, deflate)
  const mdtIndex = Number(value.get('currentDungeonIdx'))
  const slug = slugForMdtIndex(mdtIndex) ?? null
  if (slug) {
    const route = luaToRoute(table)
    return { mdt, name: route.name, uid: route.uid, mdtIndex, slug, pulls: route.pulls.length }
  }
  // A dungeon the codex does not carry: `luaToRoute` refuses it, so its name and pulls are read here,
  // the way `luaToRoute` reads them.
  const text = table.get('text')
  const uid = table.get('uid')
  const pulls = asTable(value.get('pulls'))
  return {
    mdt,
    name: typeof text === 'string' ? text : IMPORTED_ROUTE_NAME,
    uid: typeof uid === 'string' ? uid : undefined,
    mdtIndex,
    slug: null,
    pulls: pulls ? [...pulls].filter(([k, v]) => typeof k === 'number' && v instanceof Map).length : 0,
  }
}

/**
 * Every route an MDT string carries, as MDT's `DecodeRouteString` reads it
 * (`Modules/RouteBatch.lua:161-176`).
 *
 * A string without `routeBatch` is one route, read by `luaToRoute` as an import always read it: its
 * errors are today's, and its string is the one given. A batch keeps, in order, every entry with a
 * `value` table — looser than MDT's `IsRouteShapeValid`, as the design records — a `uid` seen twice
 * only the first time (`RouteBatch.lua:254-259`), and a route of a dungeon the codex does not carry
 * with no slug, for the list to show greyed.
 */
export function decodeRoutes(input: string): IncomingRoutes {
  const decoded = decodeMdtString(input)
  const marker = decoded.table.get('routeBatch')
  if (marker === undefined) {
    const route = luaToRoute(decoded.table)
    return {
      batch: false,
      routes: [{ mdt: input, name: route.name, uid: route.uid, mdtIndex: route.mdtIndex, slug: route.slug, pulls: route.pulls.length }],
    }
  }
  if (typeof marker !== 'number' || marker > BATCH_VERSION) throw new MdtUserError('batchTooNew')

  const list = asTable(decoded.table.get('routes'))
  const keys = list ? [...list.keys()].filter((k): k is number => typeof k === 'number').sort((a, b) => a - b) : []
  const routes: IncomingRoute[] = []
  const seen = new Set<string>()
  for (const key of keys) {
    const table = asTable(list!.get(key))
    const route = table ? entryOf(table, decoded.deflate) : null
    if (!route) continue
    if (route.uid !== undefined) {
      if (seen.has(route.uid)) continue
      seen.add(route.uid)
    }
    routes.push(route)
  }
  if (routes.length === 0) throw new MdtUserError('batchEmpty')
  return { batch: true, routes }
}
```

- [ ] **Step 6: Run the tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose src/lib/mdt/routeBatch.test.ts src/lib/mdt/codec.test.ts`
Expected: PASS, nothing skipped, no console output. A pull count in `BATCH_FACTS` that the decoder
contradicts is a disagreement between the decoder and what MDT showed: investigate it rather than
copying the decoder's number.

- [ ] **Step 7: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
git add src/lib/mdt/routeBatch.ts src/lib/mdt/routeBatch.test.ts src/lib/mdt/route.ts src/lib/mdt/errors.ts src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F- <<'EOF'
Read MDT's multi-route strings into one entry per route

Since MDT 6.3.15 an export of several routes is one string wrapping
them in { routeBatch, routes }, and luaToRoute rejected its root for
having no value. decodeRoutes reads it as MDT's DecodeRouteString does,
and gives each route a string of its own whose bytes are the ones MDT
wrote for it, so the list can store each route as it stores any other.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: Matching and writing an import across dungeons

**Files:**
- Modify: `src/lib/mdt/routeStore.ts`
- Modify: `src/lib/mdt/routeStore.test.ts`

**Interfaces:**
- Consumes: `decodeRoutes`, `CoveredRoute` from Task 2.
- Produces, from `src/lib/mdt/routeStore.ts`:

```ts
export interface RouteEntry { id: string; name: string; uid?: string }
export interface RouteInfo { name: string; uid?: string }
export function routeInfo(mdt: string): RouteInfo | null
export function findMatch(entries: RouteEntry[], uid: string | undefined): RouteEntry | null
export function findStoredMatch(slug: string, uid: string | undefined): RouteEntry | null
export function dropUid(mdt: string): string
export interface ImportPick { route: CoveredRoute; overwrite: boolean }
export interface ImportOutcome {
  slug: string
  id: string
  name: string
  /** The name of the route this one replaced. */
  replaced?: string
  /** The name of the route this one matched without replacing: it was added as a copy. */
  copyOf?: string
}
/** Outcomes come dungeon by dungeon, in the order the picks first name each dungeon. */
export function importRoutes(picks: ImportPick[]): ImportOutcome[]
```

`routeName` gives way to `routeInfo`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/routeStore.test.ts`, add `vi` to the vitest import, `dungeonList` to the `../data`
import, `import { decodeRoutes, type CoveredRoute } from './routeBatch'`, and `dropUid`, `findMatch`,
`findStoredMatch`, `importRoutes`, `routeInfo` to the `./routeStore` import. Append:

```ts
const OTHER = 'murder-row'
const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex

/** A route as MDT exports it: a name, and the uid MDT gives every exported route. */
const exported = (slug: string, mdtIndex: number, name: string, uid?: string) =>
  encodeMdtString(routeToLua({ ...emptyRoute(slug, mdtIndex, name), ...(uid && { uid }) }))
/** The route a string carries, read as an import reads it. */
const incoming = (mdt: string) => decodeRoutes(mdt).routes[0] as CoveredRoute
/** A dungeon's list as storage holds it: each route's name, and the uid its string carries. */
const stored = (slug: string) => loadRoutes(slug).entries.map((e) => [e.name, e.uid])

describe('Matching by uid', () => {
  it('reads a stored route’s uid with its name', () => {
    expect(routeInfo(exported(SLUG, MDT_INDEX, 'Mine', 'Abc(1)Def2G'))).toEqual({ name: 'Mine', uid: 'Abc(1)Def2G' })
    expect(routeInfo(routeNamed('Plain'))).toEqual({ name: 'Plain' })
    expect(routeInfo('not a route')).toBeNull()
  })

  it('lists each route with its uid', () => {
    writeRouteString(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Mine', 'Abc(1)Def2G'))
    expect(loadRoutes(SLUG).entries).toEqual([{ id: 'aaaaaaaa', name: 'Mine', uid: 'Abc(1)Def2G' }])
  })

  it('matches the first route of the list with the uid, as MDT’s findByUID does', () => {
    const entries = [
      { id: 'a', name: 'No uid' },
      { id: 'b', name: 'First', uid: 'U' },
      { id: 'c', name: 'Second', uid: 'U' },
    ]
    expect(findMatch(entries, 'U')?.name).toBe('First')
    expect(findMatch(entries, undefined)).toBeNull()
  })

  it('finds a stored match in the list’s order, and writes nothing', () => {
    writeRouteString(SLUG, 'bbbbbbbb', exported(SLUG, MDT_INDEX, 'Later', 'U'))
    writeRouteString(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Earlier', 'U'))
    writeIndex(SLUG, { current: 'bbbbbbbb', order: ['bbbbbbbb', 'aaaaaaaa'] })
    const before = JSON.stringify({ ...localStorage })
    expect(findStoredMatch(SLUG, 'U')?.name).toBe('Later')
    expect(findStoredMatch(SLUG, undefined)).toBeNull()
    expect(JSON.stringify({ ...localStorage })).toBe(before)
  })

  it('drops a string’s uid and keeps the rest', () => {
    const withUid = exported(SLUG, MDT_INDEX, 'Mine', 'U')
    const without = decodeMdtString(dropUid(withUid)).table
    expect(without.has('uid')).toBe(false)
    expect(without.get('value')).toEqual(decodeMdtString(withUid).table.get('value'))
  })
})

describe('Importing routes', () => {
  it('adds a route after the others, with its uid, and makes it current', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Mine'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Theirs', 'U')), overwrite: false }])
    expect(outcome).toEqual({ slug: SLUG, id: outcome.id, name: 'Theirs' })
    expect(stored(SLUG)).toEqual([['Mine', undefined], ['Theirs', 'U']])
    expect(indexNow().current).toBe(outcome.id)
  })

  it('gives an added route a free name', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Same'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Same')), overwrite: false }])
    expect(outcome.name).toBe('Same 2')
    expect(routeInfo(readRouteString(SLUG, outcome.id)!)?.name).toBe('Same 2')
  })

  it('replaces the matching route in its place when asked', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Old', 'U'))
    saveRoute(SLUG, 'bbbbbbbb', routeNamed('After'))
    const theirs = exported(SLUG, MDT_INDEX, 'New', 'U')
    const [outcome] = importRoutes([{ route: incoming(theirs), overwrite: true }])
    expect(outcome).toEqual({ slug: SLUG, id: 'aaaaaaaa', name: 'New', replaced: 'Old' })
    expect(readRouteString(SLUG, 'aaaaaaaa')).toBe(theirs)
    expect(stored(SLUG)).toEqual([['New', 'U'], ['After', undefined]])
  })

  it('replaces the first of two routes sharing the uid', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'First', 'U'))
    saveRoute(SLUG, 'bbbbbbbb', exported(SLUG, MDT_INDEX, 'Second', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'New', 'U')), overwrite: true }])
    expect(outcome.replaced).toBe('First')
  })

  it('adds a copy without its uid when the match is not replaced', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Mine', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Mine', 'U')), overwrite: false }])
    expect(outcome).toEqual({ slug: SLUG, id: outcome.id, name: 'Mine 2', copyOf: 'Mine' })
    expect(stored(SLUG)).toEqual([['Mine', 'U'], ['Mine 2', undefined]])
  })

  it('adds a route whose match is gone, though asked to replace it, as MDT does', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Mine'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Theirs', 'U')), overwrite: true }])
    expect(outcome.replaced).toBeUndefined()
    expect(stored(SLUG)).toEqual([['Mine', undefined], ['Theirs', 'U']])
  })

  it('gives a dungeon with nothing stored the imports as its whole list', () => {
    importRoutes([{ route: incoming(exported(OTHER, OTHER_INDEX, 'Theirs', 'U')), overwrite: false }])
    expect(stored(OTHER)).toEqual([['Theirs', 'U']])
  })

  it('writes to every dungeon at once, each opening on its first imported route', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Mine'))
    const outcomes = importRoutes([
      { route: incoming(exported(OTHER, OTHER_INDEX, 'There 1')), overwrite: false },
      { route: incoming(exported(SLUG, MDT_INDEX, 'Here')), overwrite: false },
      { route: incoming(exported(OTHER, OTHER_INDEX, 'There 2')), overwrite: false },
    ])
    expect(outcomes.map((o) => [o.slug, o.name])).toEqual([[OTHER, 'There 1'], [OTHER, 'There 2'], [SLUG, 'Here']])
    expect(stored(OTHER).map(([name]) => name)).toEqual(['There 1', 'There 2'])
    expect(loadRoutes(OTHER).current).toBe(outcomes[0].id)
    expect(loadRoutes(SLUG).current).toBe(outcomes[2].id)
  })

  it('writes a route’s key before the index names it', () => {
    const record = vi.spyOn(Storage.prototype, 'setItem')
    importRoutes([{ route: incoming(exported(OTHER, OTHER_INDEX, 'Theirs')), overwrite: false }])
    const keys = record.mock.calls.map(([key]) => key)
    record.mockRestore()
    const routeAt = keys.findIndex((k) => k.startsWith(`${indexKey(OTHER)}:`))
    expect(routeAt).toBeGreaterThan(-1)
    expect(keys.indexOf(indexKey(OTHER))).toBeGreaterThan(routeAt)
  })

  it('migrates a dungeon still on the key before the list, then matches against it', () => {
    localStorage.setItem(legacyKey(SLUG), exported(SLUG, MDT_INDEX, 'Saved before', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'New', 'U')), overwrite: true }])
    expect(outcome.replaced).toBe('Saved before')
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    expect(stored(SLUG)).toEqual([['New', 'U']])
  })
})
```

`SLUG`, `MDT_INDEX`, `routeNamed` (an MDT string) and `indexNow()` (the parsed index of `SLUG`) are
the file's own (`routeStore.test.ts:17-33`); `beforeEach(() => localStorage.clear())` already isolates
the tests. Decoding Murder Row's routes needs no dungeon chunk: `luaToRoute` resolves a slug from
the main chunk's `dungeonList`.

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/routeStore.test.ts`
Expected: FAIL, `routeInfo`, `findMatch` and the others are not exported.

- [ ] **Step 3: Read the uid with the name**

First search `src/` for `routeName(`: it should appear only in `routeStore.ts` (lines 142 and 192).
Anything else using it switches to `routeInfo(mdt)?.name ?? null`.

In `routeStore.ts`:

`RouteEntry` gains a field:

```ts
export interface RouteEntry {
  id: string
  name: string
  /** The `uid` the route's string carries, which an import matches against. */
  uid?: string
}
```

Replace `routeName` (lines 74-81, with its comment) with:

```ts
/** What a stored route's string says of it: its name, and its `uid` when it has one. */
export interface RouteInfo {
  name: string
  uid?: string
}

/** The name and `uid` a stored route carries, or null when it is no route this app can open. */
export function routeInfo(mdt: string): RouteInfo | null {
  try {
    const { name, uid } = luaToRoute(decodeMdtString(mdt).table)
    return uid === undefined ? { name } : { name, uid }
  } catch {
    return null
  }
}

/** A list entry, carrying the uid only when the route has one. */
const entryOf = (id: string, info: RouteInfo): RouteEntry =>
  info.uid === undefined ? { id, name: info.name } : { id, name: info.name, uid: info.uid }
```

`readLegacy` (line 138) returns `{ mdt: string; info: RouteInfo } | null`: its loop reads
`const info = routeInfo(mdt)` and returns `{ mdt, info }` when it is not null.

`migrateLegacy` takes `infos: Map<string, RouteInfo>` in place of `names`, and:

```ts
  // Alone it keeps its name; beside routes the list already holds, it takes a free one.
  const name = list.order.length
    ? uniqueName(legacy.info.name, [...infos.values()].map((i) => i.name))
    : legacy.info.name
  try {
    writeRouteString(slug, id, name === legacy.info.name ? legacy.mdt : retitle(legacy.mdt, name))
```

…the rest unchanged, ending with `return entryOf(id, { ...legacy.info, name })`.

Split the read half out of `loadRoutes`, above it:

```ts
/**
 * A dungeon's stored routes as they stand, read and never written: the index, the keys, what each
 * decodable route says of itself, and the list's order.
 */
function readList(slug: string) {
  const index = readIndex(slug)
  const strings = scanRouteStrings(slug)
  const infos = new Map<string, RouteInfo>()
  for (const [id, mdt] of strings) {
    const info = routeInfo(mdt)
    if (info !== null) infos.set(id, info)
  }
  // The index's order first, then every route it does not name, so none drops out of sight.
  const order = (index?.order ?? []).filter((id) => infos.has(id))
  for (const id of [...infos.keys()].sort()) if (!order.includes(id)) order.push(id)
  return { index, strings, infos, order }
}
```

`loadRoutes` then starts with `const { index, strings, infos, order } = readList(slug)` in place of
lines 188-198; passes `infos` to `migrateLegacy`; after a migration runs `infos.set(migrated.id,
migrated)` in place of `names.set(…)`; and ends with
`return { current, entries: order.map((id) => entryOf(id, infos.get(id)!)) }`. Every other line and
comment of it stays.

- [ ] **Step 4: Add matching and the import**

Add `import type { CoveredRoute } from './routeBatch'` to the imports, and below `saveRoute`:

```ts
/** The first entry, in list order, with that `uid`: MDT's `findByUID` (`Modules/RouteBatch.lua:67-72`). */
export function findMatch(entries: RouteEntry[], uid: string | undefined): RouteEntry | null {
  if (uid === undefined) return null
  return entries.find((e) => e.uid === uid) ?? null
}

/**
 * The stored route of a dungeon that a route with `uid` matches, read without writing anything, for
 * the import list to offer *Replace* while it renders. A route still under the key before the list
 * is not looked at: it joins the list at the import, which looks the match up again.
 */
export function findStoredMatch(slug: string, uid: string | undefined): RouteEntry | null {
  const { infos, order } = readList(slug)
  return findMatch(order.map((id) => entryOf(id, infos.get(id)!)), uid)
}

/** The same route without its `uid`, re-encoded with the deflate variant it came with. */
export function dropUid(mdt: string): string {
  const decoded = decodeMdtString(mdt)
  const table = new Map(decoded.table)
  table.delete('uid')
  return encodeMdtString(table, decoded.deflate)
}

/** A route of an import, and whether it replaces the stored route its `uid` matches. */
export interface ImportPick {
  route: CoveredRoute
  overwrite: boolean
}

/** What an import did with one route. */
export interface ImportOutcome {
  slug: string
  id: string
  name: string
  /** The name of the route this one replaced. */
  replaced?: string
  /** The name of the route this one matched without replacing: it was added as a copy. */
  copyOf?: string
}

/**
 * Writes the picked routes into their dungeons' lists, as MDT's `ImportRouteBatch` does
 * (`Modules/RouteBatch.lua:209-245`). Each dungeon is read once with `loadRoutes`, migrated and
 * repaired as a visit would, and its matches looked up there. A route replacing its match takes the
 * match's key and place, under a name free among the others; any other route is added at the end
 * under a free name, without its `uid` when it matched. Each dungeon opens on its first imported
 * route. Outcomes come dungeon by dungeon, in the order the picks first name each dungeon.
 *
 * Keys are written before the index names them. A quota error is thrown as it comes; the keys
 * already written are listed by the next read, since the keys are the truth.
 */
export function importRoutes(picks: ImportPick[]): ImportOutcome[] {
  const outcomes: ImportOutcome[] = []
  for (const slug of new Set(picks.map((p) => p.route.slug))) {
    const listed = loadRoutes(slug)
    // A dungeon with nothing stored lists one empty route kept in memory: the imports replace it.
    let entries = readRouteString(slug, listed.current) === null ? [] : listed.entries
    let current: string | undefined
    for (const { route, overwrite } of picks.filter((p) => p.route.slug === slug)) {
      const match = findMatch(entries, route.uid)
      if (match && overwrite) {
        const name = uniqueName(route.name, entries.filter((e) => e !== match).map((e) => e.name))
        writeRouteString(slug, match.id, name === route.name ? route.mdt : retitle(route.mdt, name))
        entries = entries.map((e) => (e === match ? entryOf(match.id, { name, uid: route.uid }) : e))
        outcomes.push({ slug, id: match.id, name, replaced: match.name })
        current ??= match.id
        continue
      }
      const name = uniqueName(route.name, entries.map((e) => e.name))
      const own = match ? dropUid(route.mdt) : route.mdt
      const id = newRouteId(entries.map((e) => e.id))
      writeRouteString(slug, id, name === route.name ? own : retitle(own, name))
      entries = [...entries, entryOf(id, { name, uid: match ? undefined : route.uid })]
      outcomes.push(match ? { slug, id, name, copyOf: match.name } : { slug, id, name })
      current ??= id
    }
    writeIndex(slug, { current: current!, order: entries.map((e) => e.id) })
  }
  return outcomes
}
```

- [ ] **Step 5: Run the tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose src/lib/mdt/routeStore.test.ts src/lib/mdt/useRouteDoc.test.tsx`
Expected: PASS, pristine. `useRouteDoc.test.tsx` runs too: it reads `loadRoutes`, whose entries
now carry `uid` when a route has one.

- [ ] **Step 6: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add src/lib/mdt/routeStore.ts src/lib/mdt/routeStore.test.ts
git commit -F- <<'EOF'
Match imports by uid and write them across dungeons in one call

An import can now replace a route the reader already has, as MDT's
does, and a batch writes routes into several dungeons' lists. Doing it
in the store, once per dungeon, keeps each index whole: one add per
route from the hook would list only the last, since the hook reads its
list from the render.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: `listActions.importRoutes` in the hook

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (the `./routeStore` import at line 27, `RouteListActions` at
  lines 300-319, the `listActions` memo at lines 1029-1116)
- Modify: `src/lib/mdt/useRouteDoc.test.tsx`
- Modify: `src/components/route/RoutePanel.test.tsx:57-67` (the recorder must satisfy the type)

**Interfaces:**
- Consumes: `importRoutes`, `ImportPick`, `ImportOutcome`, `loadRoutes` (Task 3); `decodeRoutes`,
  `CoveredRoute` (Task 2).
- Produces, from `useRouteDoc.ts`:

```ts
export interface ImportResult {
  /** The route the page opened: its dungeon's first imported route. Null when it received none. */
  opened: Route | null
  outcomes: ImportOutcome[]
}
// in RouteListActions:
importRoutes(picks: ImportPick[]): ImportResult
```

- [ ] **Step 1: Write the failing tests**

In `useRouteDoc.test.tsx`, add `loadRoutes` to the `./routeStore` import (line 24),
`import { decodeRoutes, type CoveredRoute } from './routeBatch'`, and `dungeonList` to the `../data`
import. Append inside `describe('The route list', …)`, after its last test:

```ts
  describe('importing several routes', () => {
    const OTHER = 'murder-row'
    const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
    const pick = (mdt: string, overwrite = false) => ({ route: decodeRoutes(mdt).routes[0] as CoveredRoute, overwrite })
    const withUid = (name: string, uid: string, pulls: Route['pulls'] = []) =>
      encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), pulls, uid }))

    it('opens the page’s first imported route and keeps the one before', () => {
      const { result } = mount()
      act(() => result.current.actions.toggleClones(0, packA))
      let opened: Route | null = null
      act(() => {
        opened = result.current.listActions.importRoutes([
          pick(mdtString([{ color: nextColor(0), clones: packB }], 'Thursday')),
          pick(mdtString([], 'Friday')),
        ]).opened
      })
      expect(opened!.name).toBe('Thursday')
      expect(result.current.route.name).toBe('Thursday')
      expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
      expect(namesOf(result.current)).toEqual(['New route', 'Thursday', 'Friday'])
    })

    it('opens the route on screen afresh when it is replaced', () => {
      const { result } = mount()
      act(() => void result.current.listActions.add(withUid('Mine', 'Abc(1)Def2G')))
      act(() => result.current.actions.toggleClones(0, packA))
      expect(result.current.canUndo).toBe(true)
      act(() => void result.current.listActions.importRoutes([
        pick(withUid('Theirs', 'Abc(1)Def2G', [{ color: nextColor(0), clones: packC }]), true),
      ]))
      expect(result.current.route.name).toBe('Theirs')
      expect(firstPullKeys(result.current.route)).toEqual(keysOf(packC))
      expect(result.current.canUndo).toBe(false)
      expect(namesOf(result.current)).toEqual(['New route', 'Theirs'])
    })

    it('leaves the page alone when its dungeon receives nothing', () => {
      const { result } = mount()
      act(() => result.current.actions.setName('Mine'))
      let opened: Route | null | undefined
      act(() => {
        opened = result.current.listActions.importRoutes([
          pick(encodeMdtString(routeToLua(emptyRoute(OTHER, OTHER_INDEX, 'There')))),
        ]).opened
      })
      expect(opened).toBeNull()
      expect(result.current.route.name).toBe('Mine')
      expect(namesOf(result.current)).toEqual(['Mine'])
      expect(loadRoutes(OTHER).entries.map((e) => e.name)).toEqual(['There'])
    })

    it('does nothing while a session is open', () => {
      const { result, unmount } = mount()
      act(() => result.current.joinRoom('LIST04', 'host'))
      let outcomes: unknown[] = []
      act(() => {
        outcomes = result.current.listActions.importRoutes([pick(mdtString([], 'Thursday'))]).outcomes
      })
      expect(outcomes).toEqual([])
      expect(result.current.routeList.entries).toHaveLength(1)
      unmount()
    })

    it('finds the imported routes again after a remount', () => {
      const first = mount()
      act(() => void first.result.current.listActions.importRoutes([pick(mdtString([], 'Thursday'))]))
      first.unmount()
      const { result } = mount()
      expect(namesOf(result.current)).toEqual(['New route', 'Thursday'])
      expect(result.current.route.name).toBe('Thursday')
    })
  })
```

`mount`, `mdtString(pulls, name)`, `namesOf`, `packA`/`packB`/`packC`, `keysOf` and
`firstPullKeys` are the file's own (`useRouteDoc.test.tsx:88-104`, `190-192`, `2387`); `nextColor`
is imported from `./route`. Room codes stay unique in the file: `LIST01` to `LIST03` are taken, and
`LIST04` is not. The tests use `toggleClones` rather than `addObject`: the object actions are #92's.

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "importing several routes"`
Expected: FAIL, `importRoutes` is not a function.

- [ ] **Step 3: Implement**

The `./routeStore` import (line 27) gains `importRoutes as importIntoLists`, `type ImportOutcome` and
`type ImportPick`. Next to `RouteListActions`:

```ts
/** What `importRoutes` did. */
export interface ImportResult {
  /** The route the page opened: its dungeon's first imported route. Null when it received none. */
  opened: Route | null
  outcomes: ImportOutcome[]
}
```

In `RouteListActions`, after `add`:

```ts
  /**
   * Writes routes into their dungeons' lists (`routeStore.ts`'s `importRoutes`), and opens the page's
   * dungeon's first imported route when it received one. Does nothing while a session is open: the
   * panel refuses a batch there before it gets here.
   */
  importRoutes(picks: ImportPick[]): ImportResult
```

In the `listActions` memo, after `add`:

```ts
      importRoutes: (picks) => {
        if (locked) return { opened: null, outcomes: [] }
        const mine = picks.some((p) => p.route.slug === slug)
        // The route on screen keeps its key before the list moves on, as for every list action.
        if (mine) keepCurrent()
        const outcomes = importIntoLists(picks)
        if (!mine) return { opened: null, outcomes }
        const next = loadRoutes(slug)
        const target = openDoc(readRouteString(slug, next.current))
        setStored(next)
        setDoc(target)
        return { opened: shown(target), outcomes }
      },
```

`loadRoutes`, `readRouteString`, `openDoc`, `setStored`, `setDoc`, `shown`, `keepCurrent` and `locked`
are all in scope there; the memo's dependency list does not change.

- [ ] **Step 4: Satisfy the type in `RoutePanel.test.tsx`'s recorder**

In `recorder()`, add to `listActions`, after `add`:

```ts
    importRoutes: (...args: unknown[]) => {
      log('importRoutes')(...args)
      return { opened: emptyRoute(SLUG, MDT_INDEX), outcomes: [] }
    },
```

- [ ] **Step 5: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose src/lib/mdt/useRouteDoc.test.tsx src/components/route/RoutePanel.test.tsx`
Expected: PASS, pristine.
Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx src/components/route/RoutePanel.test.tsx
git commit -F- <<'EOF'
Import several routes from the route list's actions

The hook writes the page's route first, hands the whole import to the
store, then opens the page's first imported route in a fresh document,
as opening any route does. A page whose dungeon received nothing keeps
its document and writes nothing of its own.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 5: The dialog frame, out of `ArrivalDialog`

A refactor: `ArrivalDialog.test.tsx` passes before and after, its one backdrop selector renamed.

**Files:**
- Create: `src/components/route/DialogFrame.tsx`
- Modify: `src/components/route/ArrivalDialog.tsx:75-154`
- Modify: `src/components/route/ArrivalDialog.test.tsx:188`

**Interfaces:**
- Produces: `DialogFrame({ titleId: string; onDismiss?: () => void; children: ReactNode })`, a
  default export; its backdrop carries `data-dialog-backdrop`.

- [ ] **Step 1: Run `ArrivalDialog.test.tsx` green before touching it**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/ArrivalDialog.test.tsx`
Expected: PASS.

- [ ] **Step 2: Rename the selector in the test, and watch it fail**

`ArrivalDialog.test.tsx:188` becomes
`fireEvent.click(container.querySelector('[data-dialog-backdrop]')!)`. Run the file: *turns it down
on a click outside* fails, on a null element.

- [ ] **Step 3: Write `src/components/route/DialogFrame.tsx`**

```tsx
// ABOUTME: The frame of a dialog centred over the map: a dimmed backdrop, and Escape or a press outside
// ABOUTME: to dismiss it. The arrival offers and the import list share it, so both answer alike.

import type { ReactNode } from 'react'

interface Props {
  /** The id of the dialog's own heading, which names it. */
  titleId: string
  /** Escape and a press on the backdrop: the dialog's own way of saying no. */
  onDismiss?: () => void
  children: ReactNode
}

export default function DialogFrame({ titleId, onDismiss, children }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onDismiss?.()
      }}
    >
      {/* A backdrop, not a button: it carries no label and is not a control in its own right.
          `fixed`, not `absolute`: the container carries padding so the card never touches the edge
          of a small screen, and an absolute backdrop would resolve against that padding box —
          leaving an undimmed strip along the bottom. */}
      <div
        data-dialog-backdrop
        className="fixed inset-0 bg-ink-950/70"
        onClick={() => onDismiss?.()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-gold-500/40 bg-ink-900 p-4 shadow-2xl"
      >
        {children}
      </div>
    </div>
  )
}
```

The backdrop comment moves from `ArrivalDialog.tsx:84-87` word for word.

- [ ] **Step 4: Use it in `ArrivalDialog`**

Import `DialogFrame from './DialogFrame'`. In the returned markup, replace the outer `<div
className="fixed inset-0 …" onKeyDown={…}>`, the backdrop with its comment, and the `role="dialog"`
`<div>` (lines 76-99), and their two closing tags (lines 152-153), with
`<DialogFrame titleId={titleId} onDismiss={decline}>` … `</DialogFrame>`. The `<h2>` and both
branches stay inside, unchanged; so do the focus effect and `if (!offer) return null`.

- [ ] **Step 5: Run the tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose src/components/route/ArrivalDialog.test.tsx src/components/route/RoutePanel.test.tsx`
Expected: PASS, pristine.

- [ ] **Step 6: Commit**

```bash
git add src/components/route/DialogFrame.tsx src/components/route/ArrivalDialog.tsx src/components/route/ArrivalDialog.test.tsx
git commit -F- <<'EOF'
Move the centred dialog's frame out of ArrivalDialog

The import list about to join it needs the same backdrop, Escape and
press outside. One frame keeps the two dialogs answering alike instead
of a copy drifting from the other.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 6: The list to tick

**Files:**
- Create: `src/components/route/RouteImportDialog.tsx`
- Create: `src/components/route/RouteImportDialog.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (at the end, after `mdtError.batchInSession`)

**Interfaces:**
- Consumes: `IncomingRoute`, `CoveredRoute`, `decodeRoutes` (Task 2); `RouteEntry`, `ImportPick`
  (Task 3); `DialogFrame` (Task 5).
- Produces:

```ts
export interface ImportRow { route: IncomingRoute; match: RouteEntry | null }
export default function RouteImportDialog(props: {
  rows: ImportRow[]
  /** A batch, even of one route, or a single route: the summary says which. */
  batch: boolean
  onImport: (picks: ImportPick[]) => void
  onCancel: () => void
}): JSX.Element
```

- [ ] **Step 1: Add the strings**

`en.ts`, after `'mdtError.batchInSession'`:

```ts
  'routeImport.title.one': 'Import a route',
  'routeImport.title.other': 'Import routes',
  'routeImport.summary.one': 'This string holds {n} route.',
  'routeImport.summary.other': 'This string holds {n} routes. Pick the ones to import.',
  'routeImport.single': 'This route is for {dungeon}.',
  'routeImport.singleMatch': 'You already have it as “{name}”.',
  'routeImport.pulls.one': '{n} pull',
  'routeImport.pulls.other': '{n} pulls',
  'routeImport.replace': 'Replace “{name}”',
  'routeImport.replaceTitle': 'Replaces your route “{name}”. Unticked, the route is imported as a copy.',
  'routeImport.unknownDungeon': 'MDT dungeon {mdtIndex}',
  'routeImport.notCovered': 'This codex does not cover this dungeon.',
  'routeImport.import': 'Import ({n})',
  'routeImport.cancel': 'Cancel',
```

`fr.ts`, after `'mdtError.batchInSession'`:

```ts
  'routeImport.title.one': 'Importer une route',
  'routeImport.title.other': 'Importer des routes',
  'routeImport.summary.one': 'Cette string contient {n} route.',
  'routeImport.summary.other': 'Cette string contient {n} routes. Choisis celles à importer.',
  'routeImport.single': 'Cette route concerne {dungeon}.',
  'routeImport.singleMatch': 'Tu l’as déjà : « {name} ».',
  'routeImport.pulls.one': '{n} pull',
  'routeImport.pulls.other': '{n} pulls',
  'routeImport.replace': 'Remplacer « {name} »',
  'routeImport.replaceTitle': 'Remplace ta route « {name} ». Décochée, la route est importée comme copie.',
  'routeImport.unknownDungeon': 'Donjon MDT {mdtIndex}',
  'routeImport.notCovered': 'Ce codex ne couvre pas ce donjon.',
  'routeImport.import': 'Importer ({n})',
  'routeImport.cancel': 'Annuler',
```

`plural(key, n)` reads `<key>.one` / `<key>.other` and passes `n` itself.

- [ ] **Step 2: Write the failing tests**

`src/components/route/RouteImportDialog.test.tsx`:

```tsx
// ABOUTME: Tests the import list: rows grouped by dungeon, Replace only where a route matches, rows of
// ABOUTME: dungeons the codex lacks greyed, and the picks handed back.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dungeonList } from '../../lib/data'
import { emptyRoute, routeToLua } from '../../lib/mdt/route'
import { decodeRoutes, type IncomingRoute } from '../../lib/mdt/routeBatch'
import { encodeMdtString } from '../../lib/mdt/string'
import { renderEn, renderFr } from '../../test/render'
import RouteImportDialog, { type ImportRow } from './RouteImportDialog'

afterEach(cleanup)

const indexOf = (slug: string) => dungeonList.find((d) => d.slug === slug)!.mdtIndex
const incoming = (slug: string, name: string, uid?: string): IncomingRoute =>
  decodeRoutes(encodeMdtString(routeToLua({ ...emptyRoute(slug, indexOf(slug), name), ...(uid && { uid }) }))).routes[0]
const uncovered: IncomingRoute = { ...incoming('murder-row', 'Elsewhere'), slug: null, mdtIndex: 9999 }

const rows: ImportRow[] = [
  { route: incoming('altar-of-fangs', 'Tuesday', 'U'), match: { id: 'a', name: 'My Tuesday', uid: 'U' } },
  { route: incoming('murder-row', 'Wednesday'), match: null },
  { route: incoming('altar-of-fangs', 'Thursday'), match: null },
  { route: uncovered, match: null },
]

const open = (over: Partial<React.ComponentProps<typeof RouteImportDialog>> = {}, render = renderEn) => {
  const onImport = vi.fn()
  const onCancel = vi.fn()
  render(<RouteImportDialog rows={rows} batch onImport={onImport} onCancel={onCancel} {...over} />)
  return { onImport, onCancel }
}

describe('The import list', () => {
  it('is a dialog named for what it imports, with a summary', () => {
    open()
    expect(screen.getByRole('dialog', { name: 'Import routes' })).toBeDefined()
    expect(screen.getByText('This string holds 4 routes. Pick the ones to import.')).toBeDefined()
  })

  it('groups the routes by dungeon, in the order the string names them', () => {
    open()
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Altar of Fangs', 'Murder Row', 'MDT dungeon 9999'])
  })

  it('ticks every route the codex can import, and counts them on the button', () => {
    open()
    for (const name of ['Tuesday', 'Wednesday', 'Thursday']) {
      expect((screen.getByRole('checkbox', { name: new RegExp(`^${name}`) }) as HTMLInputElement).checked).toBe(true)
    }
    expect(screen.getByRole('button', { name: 'Import (3)' })).toBeDefined()
  })

  it('offers Replace only on a route that matches, unticked', () => {
    open()
    const replace = screen.getByRole('checkbox', { name: 'Replace “My Tuesday”' }) as HTMLInputElement
    expect(replace.checked).toBe(false)
    expect(replace.closest('label')!.getAttribute('title')).toBe(
      'Replaces your route “My Tuesday”. Unticked, the route is imported as a copy.',
    )
    expect(screen.getAllByRole('checkbox', { name: /^Replace/ })).toHaveLength(1)
  })

  it('greys a route of a dungeon the codex does not cover, and says why', () => {
    open()
    const box = screen.getByRole('checkbox', { name: /^Elsewhere/ }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.disabled).toBe(true)
    expect(screen.getByText('This codex does not cover this dungeon.')).toBeDefined()
  })

  it('hands back the ticked routes, each saying whether it replaces its match', () => {
    const { onImport } = open()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Wednesday/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Replace “My Tuesday”' }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(onImport).toHaveBeenCalledWith([
      { route: rows[0].route, overwrite: true },
      { route: rows[2].route, overwrite: false },
    ])
  })

  it('disables Replace on a route left out, and Import when nothing is ticked', () => {
    open()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Tuesday/ }))
    expect((screen.getByRole('checkbox', { name: 'Replace “My Tuesday”' }) as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /^Wednesday/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Thursday/ }))
    expect((screen.getByRole('button', { name: 'Import (0)' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('focuses Import on opening', () => {
    open()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Import (3)' }))
  })

  it('cancels from its button, from Escape and from a press outside', () => {
    const { onCancel } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(document.querySelector('[data-dialog-backdrop]')!)
    expect(onCancel).toHaveBeenCalledTimes(3)
  })

  it('says which dungeon a single route is for, and that the reader has it', () => {
    open({ rows: [rows[0]], batch: false })
    expect(screen.getByRole('dialog', { name: 'Import a route' })).toBeDefined()
    expect(screen.getByText('This route is for Altar of Fangs. You already have it as “My Tuesday”.')).toBeDefined()
  })

  it('speaks French', () => {
    open({}, renderFr)
    const dialog = screen.getByRole('dialog', { name: 'Importer des routes' })
    expect(within(dialog).getByText('Cette string contient 4 routes. Choisis celles à importer.')).toBeDefined()
    expect(within(dialog).getByRole('heading', { level: 3, name: 'Autel des crochets' })).toBeDefined()
    expect(within(dialog).getByRole('checkbox', { name: 'Remplacer « My Tuesday »' })).toBeDefined()
    expect(within(dialog).getByText('Donjon MDT 9999')).toBeDefined()
    expect(within(dialog).getByRole('button', { name: 'Importer (3)' })).toBeDefined()
  })
})
```

Dungeon names come from `dungeons.json` through `dungeonName`, which needs no dungeon chunk:
Altar of Fangs is *Autel des crochets* in French, Murder Row *Allée du meurtre*.

- [ ] **Step 3: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteImportDialog.test.tsx`
Expected: FAIL, `./RouteImportDialog` does not resolve.

- [ ] **Step 4: Write `src/components/route/RouteImportDialog.tsx`**

```tsx
// ABOUTME: The list an MDT string's routes are picked from before an import: grouped by dungeon, each
// ABOUTME: ticked, with Replace where the reader already has the route, as MDT's own import list.

import { useEffect, useId, useRef, useState } from 'react'
import { dungeonName } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import type { CoveredRoute, IncomingRoute } from '../../lib/mdt/routeBatch'
import type { ImportPick, RouteEntry } from '../../lib/mdt/routeStore'
import DialogFrame from './DialogFrame'

/** A route of the string, and the stored route its `uid` matches, if any. */
export interface ImportRow {
  route: IncomingRoute
  match: RouteEntry | null
}

interface Props {
  rows: ImportRow[]
  /** A batch, even of one route, or a single route: the summary says which. */
  batch: boolean
  onImport: (picks: ImportPick[]) => void
  onCancel: () => void
}

const covered = (route: IncomingRoute): route is CoveredRoute => route.slug !== null

/**
 * MDT's batch import list (`Modules/RouteBatch.lua:247-353`): every route of a dungeon the codex
 * carries ticked, a route of one it does not greyed, and *Replace* unticked on a route whose `uid`
 * matches one the reader has — unticked, the route is imported as a copy. Nothing is written before
 * *Import*.
 */
export default function RouteImportDialog({ rows, batch, onImport, onCancel }: Props) {
  const { t, plural, locale } = useI18n()
  const titleId = useId()
  const importRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [included, setIncluded] = useState(() => rows.map((row) => covered(row.route)))
  const [replacing, setReplacing] = useState(() => rows.map(() => false))

  const picks: ImportPick[] = rows.flatMap((row, i) =>
    included[i] && covered(row.route) ? [{ route: row.route, overwrite: replacing[i] && row.match !== null }] : [],
  )

  // Focus is placed once, when the list opens: on Import when there is anything to import, else on
  // the way out. Ticking afterwards must not move it, so nothing here is a dependency.
  useEffect(() => {
    ;(picks.length ? importRef : cancelRef).current?.focus()
  }, [])

  // Groups in the order their dungeons first appear in the string.
  const groups: { key: string; heading: string; rows: number[] }[] = []
  rows.forEach((row, i) => {
    const key = row.route.slug ?? `mdt:${row.route.mdtIndex}`
    let group = groups.find((g) => g.key === key)
    if (!group) {
      const heading = row.route.slug
        ? dungeonName(row.route.slug, locale)
        : t('routeImport.unknownDungeon', { mdtIndex: row.route.mdtIndex })
      group = { key, heading, rows: [] }
      groups.push(group)
    }
    group.rows.push(i)
  })

  const flip = (set: typeof setIncluded, i: number) => set((values) => values.map((v, j) => (j === i ? !v : v)))
  const only = rows[0]
  const summary = batch
    ? plural('routeImport.summary', rows.length)
    : [
        t('routeImport.single', { dungeon: only.route.slug ? dungeonName(only.route.slug, locale) : '' }),
        only.match ? t('routeImport.singleMatch', { name: only.match.name }) : '',
      ]
        .join(' ')
        .trim()

  return (
    <DialogFrame titleId={titleId} onDismiss={onCancel}>
      <h2 id={titleId} className="text-sm font-semibold text-gold-400">
        {plural('routeImport.title', rows.length)}
      </h2>
      <p className="mt-2 text-xs text-ink-300">{summary}</p>

      <div className="thin-scroll mt-3 max-h-[50vh] space-y-3 overflow-y-auto">
        {groups.map((group) => (
          <section key={group.key}>
            <h3 className="text-[10px] font-bold tracking-widest text-ink-400">{group.heading}</h3>
            {group.rows.some((i) => !covered(rows[i].route)) && (
              <p className="mt-1 text-xs text-ink-500">{t('routeImport.notCovered')}</p>
            )}
            <ul className="mt-1 space-y-1">
              {group.rows.map((i) => {
                const { route, match } = rows[i]
                return (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-200">
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={included[i]}
                        disabled={!covered(route)}
                        onChange={() => flip(setIncluded, i)}
                      />
                      <span className="truncate">
                        {route.name}
                        <span className="text-ink-500"> · {plural('routeImport.pulls', route.pulls)}</span>
                      </span>
                    </label>
                    {match && (
                      <label
                        className="flex items-center gap-2 text-ink-300"
                        title={t('routeImport.replaceTitle', { name: match.name })}
                      >
                        <input
                          type="checkbox"
                          checked={replacing[i]}
                          disabled={!included[i]}
                          onChange={() => flip(setReplacing, i)}
                        />
                        {t('routeImport.replace', { name: match.name })}
                      </label>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          ref={importRef}
          onClick={() => onImport(picks)}
          disabled={picks.length === 0}
          className="flex-1 rounded border border-gold-500/60 bg-gold-500/10 px-2 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20 disabled:opacity-40"
        >
          {t('routeImport.import', { n: picks.length })}
        </button>
        <button
          ref={cancelRef}
          onClick={onCancel}
          className="rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-400 hover:border-ink-600 hover:text-ink-200"
        >
          {t('routeImport.cancel')}
        </button>
      </div>
    </DialogFrame>
  )
}
```

The buttons' classes are `ArrivalDialog`'s (lines 139 and 145). A row checkbox's accessible name is
its label's text, "Tuesday · 0 pulls": the tests match it with `^Tuesday`.

- [ ] **Step 5: Run the tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose src/components/route/RouteImportDialog.test.tsx`
Expected: PASS, pristine.
Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/components/route/RouteImportDialog.tsx src/components/route/RouteImportDialog.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F- <<'EOF'
Add the list a string's routes are picked from before an import

A batch writes into several dungeons' lists that the reader cannot see
from the page, so it is shown first, as MDT shows it: grouped by
dungeon, every importable route ticked, and Replace offered unticked
where the reader already has the route.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 7: The panel chooses the path, shows the list and reports

**Files:**
- Create: `e2e/batch.spec.ts`
- Create: `src/components/route/ImportReport.tsx`
- Modify: `src/components/route/RoutePanel.tsx` (imports at 4-30, message state at 164, `load` at
  241-246, `handleImport` at 258-274, `handleAcceptRoute` at 284-300, the `ArrivalDialog` at 334-343,
  the message at 608-618)
- Modify: `src/components/route/RoutePanel.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (after `routeImport.cancel`)

**Interfaces:**
- Consumes: `decodeRoutes`, `IncomingRoutes` (Task 2); `findStoredMatch`, `ImportOutcome`,
  `ImportPick` (Task 3); `listActions.importRoutes`, `ImportResult` (Task 4); `RouteImportDialog`,
  `ImportRow` (Task 6); the fixture's facts (Task 1).
- Produces: `ImportReport({ slug, outcomes, unticked, uncovered })`, the default export of
  `ImportReport.tsx`, carrying `data-testid="import-report"`.

- [ ] **Step 1: Write the end-to-end scenarios**

`e2e/batch.spec.ts`. `ROUTES` holds the facts Task 1 recorded, one entry per route in the string's
order, with each dungeon's English name; `PAGE` is a dungeon that received two routes, if one did.
The scenarios need at least two dungeons in the batch.

```ts
// ABOUTME: A real batch exported from MDT, imported in a real browser: picked from the list, written into
// ABOUTME: each dungeon's list, matched on a second paste, offered by a link, and imported on a phone.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const BATCH = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-batch.txt', 'utf8').trim()
/** What `src/lib/mdt/__fixtures__/README.md` records the batch to carry, in the string's order. */
const ROUTES = [
  { name: 'batch route 1', slug: '<from the README>', dungeon: '<its English name>' },
  { name: 'batch route 2', slug: '<from the README>', dungeon: '<its English name>' },
]
const PAGE = ROUTES[0]
const OTHER = ROUTES.find((r) => r.slug !== PAGE.slug)!
const ALL = `Import (${ROUTES.length})`
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

const nameField = (page: Page) => page.getByPlaceholder('Route name')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Import routes' })

async function paste(page: Page) {
  await page.getByPlaceholder('Paste an MDT string here').fill(BATCH)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog(page)).toBeVisible()
}

test('a batch pasted on one dungeon fills every dungeon’s list', async ({ page }) => {
  await page.goto(`./#/d/${PAGE.slug}/route`)
  await paste(page)
  for (const route of ROUTES) {
    await expect(dialog(page).getByRole('checkbox', { name: new RegExp(`^${route.name}`) })).toBeChecked()
  }
  await dialog(page).getByRole('button', { name: ALL }).click()

  const report = page.getByTestId('import-report')
  for (const route of ROUTES) await expect(report.getByText(`“${route.name}” added.`)).toBeVisible()
  await expect(nameField(page)).toHaveValue(PAGE.name)

  await report.getByRole('link', { name: `Open ${OTHER.dungeon}` }).click()
  await expect(page).toHaveURL(new RegExp(`#/d/${OTHER.slug}/route`))
  await expect(nameField(page)).toHaveValue(OTHER.name)
  await page.reload()
  await expect(nameField(page)).toHaveValue(OTHER.name)
})

test('the same batch pasted again offers to replace each route', async ({ page }) => {
  await page.goto(`./#/d/${PAGE.slug}/route`)
  await paste(page)
  await dialog(page).getByRole('button', { name: ALL }).click()
  await paste(page)
  for (const route of ROUTES) {
    await expect(dialog(page).getByRole('checkbox', { name: `Replace “${route.name}”` })).not.toBeChecked()
  }
  await dialog(page).getByRole('checkbox', { name: `Replace “${PAGE.name}”` }).check()
  await dialog(page).getByRole('button', { name: ALL }).click()
  const report = page.getByTestId('import-report')
  await expect(report.getByText(`“${PAGE.name}” replaced “${PAGE.name}”.`)).toBeVisible()
  await expect(report.getByText(`“${OTHER.name} 2” added as a copy: you already had “${OTHER.name}”.`)).toBeVisible()
})

test('a link carrying a batch shows the list', async ({ page }) => {
  await page.goto(`./#/d/${PAGE.slug}/route?route=${encodeURIComponent(BATCH)}`)
  await expect(dialog(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Load this route' })).toHaveCount(0)
  await dialog(page).getByRole('button', { name: ALL }).click()
  await expect(nameField(page)).toHaveValue(PAGE.name)
  await expect(page).not.toHaveURL(/route=/)
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the list fits the screen and imports by touch', async ({ page }) => {
    // The route panel is in front on a phone's arrival (`DungeonPage.tsx:391-394`).
    await page.goto(`./#/d/${PAGE.slug}/route`)
    await page.getByPlaceholder('Paste an MDT string here').fill(BATCH)
    await page.getByRole('button', { name: 'Import', exact: true }).tap()
    await expect(dialog(page)).toBeVisible()
    const box = (await dialog(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    const importButton = dialog(page).getByRole('button', { name: ALL })
    await expect(importButton).toBeInViewport()
    await importButton.tap()
    await expect(page.getByTestId('import-report')).toBeVisible()
  })
})
```

- [ ] **Step 2: Watch them fail**

Run in the background, the suite builds the app and starts the relay itself (`playwright.config.ts`):
`export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/batch.spec.ts > "C:/Users/damien/AppData/Local/Temp/claude/s/798232298359/scratchpad/e2e-batch-red.txt" 2>&1`
Expected: every scenario fails waiting for the dialog: a paste still goes to `add`, whose
`luaToRoute` refuses the batch's root with `noValue`.

- [ ] **Step 3: Add the report's strings**

`en.ts`, after `'routeImport.cancel'`:

```ts
  'routeImport.added': '“{name}” added.',
  'routeImport.replaced': '“{name}” replaced “{old}”.',
  'routeImport.copy': '“{name}” added as a copy: you already had “{match}”.',
  'routeImport.open': 'Open {dungeon}',
  'routeImport.leftOut': 'Not imported: {parts}.',
  'routeImport.unticked.one': '{n} unticked',
  'routeImport.unticked.other': '{n} unticked',
  'routeImport.uncovered.one': '{n} for a dungeon this codex does not cover',
  'routeImport.uncovered.other': '{n} for dungeons this codex does not cover',
```

`fr.ts`, after `'routeImport.cancel'`:

```ts
  'routeImport.added': '« {name} » ajoutée.',
  'routeImport.replaced': '« {name} » a remplacé « {old} ».',
  'routeImport.copy': '« {name} » ajoutée comme copie : tu avais déjà « {match} ».',
  'routeImport.open': 'Ouvrir {dungeon}',
  'routeImport.leftOut': 'Non importées : {parts}.',
  'routeImport.unticked.one': '{n} décochée',
  'routeImport.unticked.other': '{n} décochées',
  'routeImport.uncovered.one': '{n} pour un donjon que ce codex ne couvre pas',
  'routeImport.uncovered.other': '{n} pour des donjons que ce codex ne couvre pas',
```

- [ ] **Step 4: Write the failing unit tests**

In `RoutePanel.test.tsx`: add `beforeEach` to the vitest import; `dungeonList` to the
`../../lib/data` import; `import { writeIndex, writeRouteString } from '../../lib/mdt/routeStore'`;
`type ImportResult` to the `../../lib/mdt/useRouteDoc` type import;
`import type { LuaValue } from '../../lib/mdt/cbor'`.

**Two existing tests change, because the behaviour they pinned changes by decision:**

1. *translates a codec error into a sentence instead of leaking it raw* (line 573) pastes `'x'`. The
   panel now decodes before calling `add`, so `'x'` stops at `unknownFormat` before `add` can throw.
   Its point — an error that is no `MdtUserError` surfaces as its own message — is kept by pasting a
   string that decodes: line 602's `{ target: { value: 'x' } }` becomes
   `{ target: { value: mdt(routeWith(1)) } }` (`mdt` is the describe's own helper, line 549).
2. `importForeign` (lines 607-654) pastes `'x'` outside a session with `add` throwing
   `wrongDungeon`. Outside a session another dungeon's route now goes to the list (design, decision
   6); the refusal stays in a session, where `actions.importRoute` throws it. In the helper, the
   `listActions={{ ...listActions, add: … }}` override (lines 622-627) becomes `listActions={listActions}`,
   `actions={actions}` becomes

   ```tsx
        actions={{
          ...actions,
          importRoute: () => {
            throw new MdtUserError('wrongDungeon', { slug: 'murder-row' })
          },
        }}
   ```

   `collab={offline}` becomes `collab={{ ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true }}`,
   and line 642's `{ target: { value: 'x' } }` becomes `{ target: { value: mdt(routeWith(1)) } }`.
   Its doc comment gains: "Outside a session, another dungeon's route is offered in the import list
   instead (`RouteImportDialog`); the refusal is a session's." Its two tests become *names the
   dungeon when a session’s import is for a different one* and *names that dungeon in the reader’s
   language*, their assertions unchanged.

Then append, after the last describe:

```tsx
describe('Importing through the list', () => {
  const OTHER = 'murder-row'
  const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
  const inSession: CollabState = { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true }
  const mdt = (route: Route) => encodeMdtString(routeToLua(route))
  const here = (name: string, uid?: string) => mdt({ ...emptyRoute(SLUG, MDT_INDEX, name), ...(uid && { uid }) })
  const there = (name: string) => mdt(emptyRoute(OTHER, OTHER_INDEX, name))
  /** MDT's wrapper around routes this app wrote: the panel's wiring is under test here, not the codec. */
  const batchOf = (...routes: Route[]) =>
    encodeMdtString(
      new Map<string | number, LuaValue>([
        ['routeBatch', 1],
        ['routes', new Map(routes.map((r, i) => [i + 1, routeToLua(r)]))],
      ]),
    )
  const twoDungeons = () => batchOf(emptyRoute(SLUG, MDT_INDEX, 'Here'), emptyRoute(OTHER, OTHER_INDEX, 'There'))
  const paste = (text: string, button = 'Import') => {
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string|Colle ici une string MDT/), { target: { value: text } })
    fireEvent.click(screen.getByText(button))
  }
  const field = () => screen.getByPlaceholderText(/Paste an MDT string/) as HTMLTextAreaElement

  beforeEach(() => localStorage.clear())

  it('imports a route of this dungeon that matches nothing at once, as before', () => {
    const { calls } = mount()
    paste(here('Mine'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.some((c) => c.startsWith('add('))).toBe(true)
  })

  it('offers Replace for a route the reader already has', () => {
    writeRouteString(SLUG, 'aaaaaaaa', here('Stored', 'U'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa'] })
    const { calls } = mount()
    paste(here('Theirs', 'U'))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Replace “Stored”' }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))
    expect(calls.find((c) => c.startsWith('importRoutes('))).toContain('"overwrite":true')
    expect(calls.some((c) => c.startsWith('add('))).toBe(false)
  })

  it('lists a route of another dungeon instead of refusing it', () => {
    const { calls } = mount()
    paste(there('There'))
    expect(screen.getByRole('heading', { level: 3, name: 'Murder Row' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))
    expect(calls.some((c) => c.startsWith('importRoutes('))).toBe(true)
  })

  it('lists every route of a batch, and empties the field once imported', () => {
    mount()
    paste(twoDungeons())
    expect(screen.getByText('This string holds 2 routes. Pick the ones to import.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field().value).toBe('')
  })

  it('keeps the pasted text when the list is cancelled', () => {
    const { calls } = mount()
    const text = twoDungeons()
    paste(text)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field().value).toBe(text)
    expect(calls.some((c) => c.startsWith('importRoutes('))).toBe(false)
  })

  it('refuses a batch during a session, saying why', () => {
    const { calls } = mount({ collab: inSession })
    paste(twoDungeons())
    expect(screen.getByText(/This string carries several routes\. In a session/)).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.some((c) => c.startsWith('importRoute('))).toBe(false)
  })

  it('reports every route, links the other dungeons and counts what stayed out', () => {
    const result: ImportResult = {
      opened: routeWith(3),
      outcomes: [
        { slug: SLUG, id: 'a', name: 'Here', replaced: 'Old here' },
        { slug: OTHER, id: 'b', name: 'There' },
        { slug: OTHER, id: 'c', name: 'Mine 2', copyOf: 'Mine' },
      ],
    }
    const { listActions } = recorder()
    const pulls: number[] = []
    mount({ listActions: { ...listActions, importRoutes: () => result }, onCurrentPullChange: (i) => pulls.push(i) })
    paste(batchOf(emptyRoute(SLUG, MDT_INDEX, 'Here'), emptyRoute(OTHER, OTHER_INDEX, 'There'), emptyRoute(OTHER, OTHER_INDEX, 'Skipped')))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Skipped/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    const report = within(screen.getByTestId('import-report'))
    expect(report.getByText('“Here” replaced “Old here”.')).toBeDefined()
    expect(report.getByText('“There” added.')).toBeDefined()
    expect(report.getByText('“Mine 2” added as a copy: you already had “Mine”.')).toBeDefined()
    expect(report.getByText('Not imported: 1 unticked.')).toBeDefined()
    expect(report.getByRole('link', { name: 'Open Murder Row' }).getAttribute('href')).toBe('#/d/murder-row/route')
    expect(report.queryByRole('link', { name: 'Open Altar of Fangs' })).toBeNull()
    expect(pulls.at(-1)).toBe(2)
  })

  it('reports in French', () => {
    const { listActions } = recorder()
    const result: ImportResult = { opened: null, outcomes: [{ slug: OTHER, id: 'b', name: 'There' }] }
    mount({ listActions: { ...listActions, importRoutes: () => result } }, renderFr)
    paste(there('There'), 'Importer')
    fireEvent.click(screen.getByRole('button', { name: 'Importer (1)' }))
    const report = within(screen.getByTestId('import-report'))
    expect(report.getByText('« There » ajoutée.')).toBeDefined()
    expect(report.getByRole('link', { name: 'Ouvrir Allée du meurtre' })).toBeDefined()
  })
})

describe('A batch carried by a link', () => {
  const OTHER = 'murder-row'
  const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
  const link = encodeMdtString(
    new Map<string | number, LuaValue>([
      ['routeBatch', 1],
      ['routes', new Map([[1, routeToLua(emptyRoute(SLUG, MDT_INDEX, 'Here'))], [2, routeToLua(emptyRoute(OTHER, OTHER_INDEX, 'There'))]])],
    ]),
  )

  beforeEach(() => localStorage.clear())

  it('shows the list in place of the route card', () => {
    mount({ pendingRoute: link })
    expect(screen.getByRole('dialog', { name: 'Import routes' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Load this route' })).toBeNull()
  })

  it('turns the offer down when the list is cancelled', () => {
    const onDeclineRoute = vi.fn()
    mount({ pendingRoute: link, onDeclineRoute })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onDeclineRoute).toHaveBeenCalledOnce()
  })

  it('drops the parameter once imported', () => {
    const onRouteLoaded = vi.fn()
    const { calls } = mount({ pendingRoute: link, onRouteLoaded })
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(calls.some((c) => c.startsWith('importRoutes('))).toBe(true)
    expect(onRouteLoaded).toHaveBeenCalledOnce()
  })

  it('is refused during a session, and the offer dropped', () => {
    const onDeclineRoute = vi.fn()
    mount({
      pendingRoute: link,
      onDeclineRoute,
      collab: { ...offline, status: 'connected', room: 'ABC123', mode: 'host', synced: true },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Load this route' }))
    expect(screen.getByText(/This string carries several routes/)).toBeDefined()
    expect(onDeclineRoute).toHaveBeenCalledOnce()
  })
})
```

`mount` spreads its `over` last (`RoutePanel.test.tsx:157`), so a `listActions` passed there replaces
the recorder's, and `calls` then records nothing of it.

- [ ] **Step 5: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx`
Expected: the two new describes fail (no dialog, no report); the edited `importForeign` tests and
the edited codec-error test already pass, since the session's import path and `add` are unchanged.

- [ ] **Step 6: Write `src/components/route/ImportReport.tsx`**

```tsx
// ABOUTME: What an import through the list did, route by route and dungeon by dungeon, with a link to
// ABOUTME: each other dungeon that received a route, and what stayed out.

import { dungeonName } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import type { ImportOutcome } from '../../lib/mdt/routeStore'

interface Props {
  /** The page's dungeon: its routes need no link, the page has opened one. */
  slug: string
  outcomes: ImportOutcome[]
  /** Routes of covered dungeons the reader left unticked. */
  unticked: number
  /** Routes of dungeons the codex does not cover. */
  uncovered: number
}

export default function ImportReport({ slug, outcomes, unticked, uncovered }: Props) {
  const { t, plural, locale } = useI18n()
  const slugs = [...new Set(outcomes.map((o) => o.slug))]
  const line = (o: ImportOutcome) =>
    o.replaced !== undefined
      ? t('routeImport.replaced', { name: o.name, old: o.replaced })
      : o.copyOf !== undefined
        ? t('routeImport.copy', { name: o.name, match: o.copyOf })
        : t('routeImport.added', { name: o.name })
  const leftOut = [
    unticked > 0 ? plural('routeImport.unticked', unticked) : null,
    uncovered > 0 ? plural('routeImport.uncovered', uncovered) : null,
  ].filter((part): part is string => part !== null)

  return (
    <div
      data-testid="import-report"
      role="status"
      className="space-y-2 rounded border border-threat-low/40 bg-threat-low/10 px-3 py-2 text-xs text-threat-low"
    >
      {slugs.map((s) => (
        <div key={s}>
          <p className="font-semibold">{dungeonName(s, locale)}</p>
          <ul>
            {outcomes
              .filter((o) => o.slug === s)
              .map((o) => (
                <li key={o.id}>{line(o)}</li>
              ))}
          </ul>
          {/* A plain hash link: the app routes on the hash, and the page remounts on another dungeon. */}
          {s !== slug && (
            <a href={`#/d/${s}/route`} className="underline hover:text-ink-100">
              {t('routeImport.open', { dungeon: dungeonName(s, locale) })}
            </a>
          )}
        </div>
      ))}
      {leftOut.length > 0 && <p>{t('routeImport.leftOut', { parts: leftOut.join(', ') })}</p>}
    </div>
  )
}
```

The box takes the classes of the panel's `ok` message (`RoutePanel.tsx:612`).

- [ ] **Step 7: Rewire `RoutePanel.tsx`**

Imports: add `decodeRoutes, type IncomingRoutes` from `../../lib/mdt/routeBatch`; `findStoredMatch,
type ImportOutcome, type ImportPick` from `../../lib/mdt/routeStore`; `RouteImportDialog, { type
ImportRow }` from `./RouteImportDialog`; `ImportReport` from `./ImportReport`.

The message state (line 164) becomes:

```tsx
  /** The panel's one channel for what the reader must read: a sentence, or what an import did. */
  const [message, setMessage] = useState<
    | { kind: 'ok' | 'error'; text: string }
    | { kind: 'report'; outcomes: ImportOutcome[]; unticked: number; uncovered: number }
    | null
  >(null)
  /** A pasted string's routes, while the list asks which to import. */
  const [pasted, setPasted] = useState<{ rows: ImportRow[]; batch: boolean } | null>(null)
```

`onMessage={setMessage}` (line 579) still typechecks: `CollabSection`'s `onMessage` takes the
narrower `{ kind: 'ok' | 'error'; text: string }` (line 695).

Replace `load` and its comment (lines 241-246) with:

```tsx
  /**
   * The rows the import list shows for a string, or null when it imports at once: a single route of
   * this dungeon that matches no stored route, exactly as an import always worked. Everything else —
   * a batch, another dungeon's route, a route the reader already has — is picked from the list first.
   * Matches are read without writing (`findStoredMatch`), so this can run while rendering.
   */
  const rowsFor = (incoming: IncomingRoutes): ImportRow[] | null => {
    const rows = incoming.routes.map((route) => ({
      route,
      match: route.slug ? findStoredMatch(route.slug, route.uid) : null,
    }))
    if (!incoming.batch && rows[0].route.slug === slug && !rows[0].match) return null
    return rows
  }

  /**
   * Where a pasted or linked string goes. In a session it replaces the shared route, for everyone, as
   * it always has, and a batch is refused: a session shares one route. Outside one it joins the list
   * and opens, as MDT's import does (`Modules/Presets.lua:466-482`), at once or after the import list
   * (`rowsFor`). Returns the route opened, or null while the list asks.
   */
  const receive = (mdt: string, from: 'paste' | 'link'): Route | null => {
    const incoming = decodeRoutes(mdt)
    if (collab.status !== 'off') {
      if (incoming.batch) throw new MdtUserError('batchInSession')
      return actions.importRoute(mdt)
    }
    const rows = rowsFor(incoming)
    if (!rows) return listActions.add(mdt)
    if (from === 'paste') setPasted({ rows, batch: incoming.batch })
    return null
  }

  /**
   * A link's string, decoded as a paste would be: its rows when it needs the list, shown in place of
   * the route card. A string that does not decode keeps the card, whose button reports the error.
   * Worked out again when the link, the session or the dungeon changes; `rowsFor` reads storage, which
   * only this page's own imports change while the link stands.
   */
  const linked = useMemo(() => {
    if (!pendingRoute || collab.status !== 'off') return null
    try {
      const incoming = decodeRoutes(pendingRoute)
      const rows = rowsFor(incoming)
      return rows && { rows, batch: incoming.batch }
    } catch {
      return null
    }
  }, [pendingRoute, collab.status, slug])
  const importOffer = pasted
    ? { ...pasted, from: 'paste' as const }
    : linked
      ? { ...linked, from: 'link' as const }
      : null

  /** The list's picks, imported and reported, then the field emptied or the link dropped. */
  const handlePicks = (picks: ImportPick[]) => {
    if (!importOffer) return
    const left = importOffer.rows.filter((row) => !picks.some((p) => p.route === row.route))
    try {
      const { opened, outcomes } = listActions.importRoutes(picks)
      if (opened) onCurrentPullChange(Math.max(0, opened.pulls.length - 1))
      setMessage({
        kind: 'report',
        outcomes,
        unticked: left.filter((row) => row.route.slug !== null).length,
        uncovered: left.filter((row) => row.route.slug === null).length,
      })
      if (importOffer.from === 'paste') setImportText('')
      else onRouteLoaded?.()
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
    setPasted(null)
  }

  const cancelImport = () => (importOffer?.from === 'link' ? onDeclineRoute?.() : setPasted(null))
```

`handleImport` (lines 258-274) becomes, its comment kept and extended by one sentence:

```tsx
  const handleImport = () => {
    try {
      // A route for another dungeon is refused by `add` and `importRoute` themselves and arrives here as an
      // `MdtUserError`, translated below like any other. It used to be caught on this line
      // instead — after the import had already replaced the document — so the reader got an
      // error message *and* a route rebuilt out of references to different mobs. A batch in a
      // session is refused the same way, by `receive`.
      const imported = receive(importText, 'paste')
      if (!imported) return
      onCurrentPullChange(Math.max(0, imported.pulls.length - 1))
      setImportText('')
      setMessage({
        kind: 'ok',
        text: plural('route.imported', imported.pulls.length, { name: imported.name }),
      })
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err, t, locale) })
    }
  }
```

In `handleAcceptRoute`, `const imported = load(pendingRoute)` becomes
`const imported = receive(pendingRoute, 'link')`, followed by `if (!imported) return`; the rest stays.

The `ArrivalDialog` (lines 334-343) takes `pendingRoute={linked ? null : pendingRoute}`, and right after
it:

```tsx
      {importOffer && (
        <RouteImportDialog
          // Another string is another list: its ticks start afresh.
          key={importOffer.rows.map((row) => row.route.mdt).join('|')}
          rows={importOffer.rows}
          batch={importOffer.batch}
          onImport={handlePicks}
          onCancel={cancelImport}
        />
      )}
```

The message block (lines 608-618) becomes:

```tsx
      {message?.kind === 'report' && (
        <ImportReport slug={slug} outcomes={message.outcomes} unticked={message.unticked} uncovered={message.uncovered} />
      )}
      {message && message.kind !== 'report' && (
        <p
          className={`rounded border px-3 py-2 text-xs ${
            message.kind === 'ok'
              ? 'border-threat-low/40 bg-threat-low/10 text-threat-low'
              : 'border-threat-lethal/40 bg-threat-lethal/10 text-threat-lethal'
          }`}
        >
          {message.text}
        </p>
      )}
```

- [ ] **Step 8: Run the unit tests and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app --reporter=verbose src/components/route/`
Expected: PASS, pristine.
Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 9: Run the end-to-end scenarios green**

Run in the background:
`export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/batch.spec.ts > "C:/Users/damien/AppData/Local/Temp/claude/s/798232298359/scratchpad/e2e-batch.txt" 2>&1`
Expected: 4 passed.

- [ ] **Step 10: Commit**

```bash
git add e2e/batch.spec.ts src/components/route/ImportReport.tsx src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F- <<'EOF'
Import MDT's multi-route strings from the paste box and from links

A batch, another dungeon's route and a route the reader already has now
go through the list; a single route of the page's dungeon that matches
nothing still imports at once. A session shares one route, so a batch
is refused there with the reason. What an import through the list did
is reported route by route, with a link to every other dungeon that
received one. The real batch was watched failing end to end first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 8: Documentation, the whole suite, and the pull request

**Files:**
- Modify: `README.md:203-204`, `README.md:272-274`
- Modify: `.claude/skills/mdt-pipeline/SKILL.md` (sections 2 and 3)
- Modify: `.claude/skills/testing/SKILL.md` (the Unit, Integration and End-to-end rows, the fixture
  table, the spec list)

- [ ] **Step 1: README**

Lines 203-204 become:

```markdown
- paste an MDT string to import it as a new route (current `!~MDT2~` and legacy `!` formats); a
  link carrying a route adds it the same way, beside yours. A string MDT exported with several
  routes (its *Multiple Routes* export), another dungeon's route, or a route you already have opens
  a list first: tick the routes to import, each joins its own dungeon's list, and *Replace* swaps
  one you already have for the incoming one;
```

In lines 272-274, "an import replaces the shared route, for everyone." becomes "an import replaces
the shared route, for everyone; a string carrying several routes is refused there."

- [ ] **Step 2: `mdt-pipeline` skill**

After line 189 ("We **always** write MDT2…"), add:

```markdown
A string can also be MDT's **multi-route wrapper**, `{ routeBatch = 1, routes = { … } }`, which its
*Multiple Routes* export writes for two routes or more (`Modules/RouteBatch.lua:146-154`).
[routeBatch.ts](../../../src/lib/mdt/routeBatch.ts)'s `decodeRoutes` reads both shapes and gives
each route a string of its own, re-encoded; `real-export-batch.txt` proves each one's CBOR is the
slice MDT wrote. The app itself still writes one route per string.
```

In section 3's list (line 247), add after the `real-export.txt` item:

```markdown
- a **batch actually exported from the game**, `__fixtures__/real-export-batch.txt` — MDT's
  multi-route wrapper, read by [routeBatch.test.ts](../../../src/lib/mdt/routeBatch.test.ts).
```

In "Do not make the test circular" (lines 256-259), "only the `text` field and, where present,
`createdBy.name` and `createdBy.realm` were rewritten" becomes "only the `text` field and, where
present, `createdBy.name` and `createdBy.realm` were rewritten — every route's, in a batch".

- [ ] **Step 3: `testing` skill**

- Unit row (line 36): `mdt/routeBatch` after `mdt/routeStore`; and `fixture-patch` beside the other
  `scripts/` modules if the row names them one by one.
- Integration row (line 37): `RouteImportDialog`, `ImportReport` and `DialogFrame` beside
  `RoutePanel`, `PullMenu` and `RouteSwitcher`.
- End-to-end row (line 39), just before " — plus one smoke test": `; a real batch exported from MDT,
  pasted on one dungeon and filling each dungeon's list, matched on a second paste with *Replace*,
  offered by a link, and imported by touch on a phone`.
- Fixture table, after line 70:
  `| \`src/lib/mdt/__fixtures__/real-export-batch.txt\` | \`routeBatch.ts\`, \`e2e/batch.spec.ts\` | MDT's multi-route wrapper, and the only proof each route's bytes are the ones MDT wrote |`
- Spec list (line 165): `e2e/batch.spec.ts` first, the list being alphabetical.

- [ ] **Step 4: The whole suite, pristine**

Run in the background:
`export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --reporter=verbose > "C:/Users/damien/AppData/Local/Temp/claude/s/798232298359/scratchpad/unit.txt" 2>&1`
then search the file for `stderr`, `Warning`, `skipped` and `FAIL`.
Expected: every test passes, no fixture test skipped. The relay project's workerd WebSocket line is
not documented in the testing skill; a line that `main` prints too is not this branch's, so check
on `main` before calling it known, and name it in the pull request either way.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — exit 0.
Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build` — exit 0.
Run in the background:
`export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > "C:/Users/damien/AppData/Local/Temp/claude/s/798232298359/scratchpad/e2e.txt" 2>&1`
Expected: every scenario passes. The relay's `Uncaught Error: internal error` line is the one the
testing skill documents (`SKILL.md:191-206`); any other line is this branch's to explain.

- [ ] **Step 5: Commit**

```bash
git add README.md .claude/skills/mdt-pipeline/SKILL.md .claude/skills/testing/SKILL.md
git commit -F- <<'EOF'
Document importing MDT's multi-route strings

The README tells a reader what a batch does and that a session refuses
it; the skills point the next agent at routeBatch.ts, its real fixture
and the scenarios that cover it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

- [ ] **Step 6: The pull request**

Push the branch and open a pull request against `main`. Its body carries `Closes #56` and ends with
`🤖 Generated with [Claude Code](https://claude.com/claude-code)`. It names:
- the two existing tests that changed and why (Task 7, Step 4);
- the summary sentence counting routes only, not dungeons (design, "The list");
- the follow-up: exporting several routes from our list, as MDT's *Multiple Routes* does;
- #102 and #104, which also touch the import path and `RoutePanel`.
