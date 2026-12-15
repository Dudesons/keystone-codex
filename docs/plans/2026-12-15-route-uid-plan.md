# A uid on every exported route — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** importing a route again after changing it here makes MDT offer *Overwrite*, and this codex
*Replace*, because every export carries the uid the route got at its first one.

**Architecture:**
- `routeStore.ts` draws a uid in MDT's alphabet and gives one to a stored route that has none.
- The route's Y.js document holds the uid of the route on screen, under a key that names the preset it
  belongs to, so a racing import never inherits it. `RouteActions.ensureUid()` gives and returns it.
- `RoutePanel`'s three exports ask for it before they write the clipboard.

**Tech Stack:** React 19, TypeScript, Y.js, Vitest 4 (jsdom), Playwright (Chromium, local relay).

**Spec:** `docs/plans/2026-12-15-route-uid-design.md`. Every decision below is argued there.

## Global Constraints

- Read `AGENTS.md`, `.claude/skills/mdt-pipeline/SKILL.md` and `.claude/skills/testing/SKILL.md` first.
- TDD: write the test, watch it fail for the stated reason, then implement. No mocks: component tests
  stub `navigator.clipboard` only, and `RoutePanel.test.tsx` records the calls to `actions`.
- No author, no `addonVersion`, no new interface string.
- Room codes are unique across `describe` blocks in `useRouteDoc.test.tsx`.
- Commits: imperative subject, a body saying why, files staged by name.

---

### Task 1: The store — `newUid`, `withStoredUid`

**Files:**
- Modify: `src/lib/mdt/routeStore.ts`
- Test: `src/lib/mdt/routeStore.test.ts`

**Interfaces:**
- Produces:
  - `export function newUid(): string`
  - `export function withStoredUid(slug: string, route: Pick<ShareableRoute, 'id' | 'mdt'>): string`

- [ ] **Step 1: failing tests** — `newUid()` matches `/^[a-zA-Z0-9()]{11}$/` and two draws differ.
  `withStoredUid`: gives a uid to a stored route without one, writes it under the same key and returns
  what it wrote; returns the same uid the second time; returns a string that has a uid unchanged and
  writes nothing; changes nothing else in the table and keeps a zlib string zlib; reads the string as
  stored now rather than as listed; returns a route deleted meanwhile as listed, without writing it
  back; returns the string with its uid when storage refuses the write.
- [ ] **Step 2:** run `npx vitest run src/lib/mdt/routeStore.test.ts`: the imports are undefined.
- [ ] **Step 3: implement.** `retitle`, `dropUid` and `withStoredUid` edit a string's table the same
  way, so they share one private helper:

```ts
/** The same route with its table changed by `edit`, re-encoded with the deflate variant it came with. */
function edited(mdt: string, edit: (table: LuaTable) => void): string {
  const decoded = decodeMdtString(mdt)
  const table = new Map(decoded.table)
  edit(table)
  return encodeMdtString(table, decoded.deflate)
}
```

```ts
export function withStoredUid(slug: string, route: Pick<ShareableRoute, 'id' | 'mdt'>): string {
  const stored = readRouteString(slug, route.id)
  if (stored === null) return route.mdt
  if (routeInfo(stored)?.uid !== undefined) return stored
  const mdt = edited(stored, (table) => table.set('uid', newUid()))
  try {
    writeRouteString(slug, route.id, mdt)
  } catch {
    // Storage refused it: the copy still leaves, and the next export draws another uid.
  }
  return mdt
}
```

- [ ] **Step 4:** the file passes. **Step 5:** commit.

### Task 2: The document — `Route.uid`, `ensureUid`, `keepCopy`

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `newUid`, `findStoredMatch` (`./routeStore`); the private `adopted`, `adoptedKey`,
  `forgetAdopted`.
- Produces: `RouteActions.ensureUid(): string`; `readRoute` fills `Route.uid`.

- [ ] **Step 1: failing tests**, in a `describe('The uid of an exported route')` beside `Key level`:
  given once and exported; kept across an edit and a reload; an imported uid returned with no update
  written; outside undo; dropped by an import without one, by a reset and by a duplicate; replaced by an
  import's own; shared by a guest's export with the host, and saved by the host; two peers' first
  exports converge (`editAtOnce`); an import racing a peer's export keeps its own uid, or none
  (`editAtOnce`, both cases); a guest's second copy of the room's route has none. `'uid'` joins the
  adopted keys checked by `leaves no adopted container in the room after %s`.
- [ ] **Step 2:** run the file: `ensureUid is not a function`.
- [ ] **Step 3: implement.**

```ts
/** The key of the shared document that holds the uid given here (`RouteActions.ensureUid`). */
const UID = 'uid'

/** The route's uid: the one given here, else the one the imported preset came with. */
function readUid(root: Y.Map<unknown>, source: LuaTable | undefined): string | undefined {
  const uid = adopted<unknown>(root, UID) ?? source?.get('uid')
  return typeof uid === 'string' ? uid : undefined
}
```

```ts
ensureUid: () => {
  const root = doc.getMap('route')
  const known = readUid(root, decodeSource(root.get('source') as string | undefined))
  if (known !== undefined) return known
  const uid = newUid()
  doc.transact(() => root.set(adoptedKey(root, UID), uid))
  return uid
},
```

  `importRoute` and `reset` call `forgetAdopted(root, UID)`. `keepCopy` deletes the uid from its table
  when `findStoredMatch(slug, route.uid)` finds one of the reader's routes.
- [ ] **Step 4:** the file passes. **Step 5:** commit.

### Task 3: The three exports

**Files:**
- Modify: `src/components/route/RoutePanel.tsx`, `src/components/route/RouteExportDialog.tsx`
- Test: `RoutePanel.test.tsx`, `RouteExportDialog.test.tsx`, `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `actions.ensureUid()`, `withStoredUid`.
- Produces: `RouteExportDialog`'s `onCopy: (routes: PickedRoute[]) => void`, where
  `export type PickedRoute = ShareableRoute & { slug: string }`.

- [ ] **Step 1: failing tests** — the recorder's `ensureUid` answers a fixed uid. *Copy MDT string* and
  the link carry it; a guest with an empty, unsynced document asks for none and the string has none;
  *Copy several…* gives each ticked route a uid, asks the document for one only when the reader's own
  open route is ticked, never for a guest. `DungeonPage.test.tsx`: with the real document, *Copy
  several…* then a rename leaves the stored route with the uid that was copied.
- [ ] **Step 2:** they fail on the missing uid.
- [ ] **Step 3: implement.**

```ts
/** A guest's document until the room's route reaches it: empty, so nothing about the route can be read from it. */
const nothingReceived = collab.mode === 'guest' && !collab.synced && !hasRoute

/** The route on screen as an MDT string, under the uid that lets MDT recognise it later. */
const exported = () => encodeMdtString(routeToLua(nothingReceived ? route : { ...route, uid: actions.ensureUid() }))
```

- [ ] **Step 4:** the three files pass. **Step 5:** commit.

### Task 4: End to end, and the documents

**Files:**
- Create: `e2e/route-uid.spec.ts`
- Modify: `README.md`, `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/testing/SKILL.md`, the
  comment of `encodeRoutes` in `src/lib/mdt/routeBatch.ts`

- [ ] **Step 1:** two scenarios: copy, add a pull, copy again (same uid), paste back (*Replace* is
  offered and puts the route in place of the old one); a guest copies the room's route before the host
  does (one uid).
- [ ] **Step 2:** prove each scenario can fail: run it once with `ensureUid` not asked for.
- [ ] **Step 3:** update the documents. **Step 4:** full suites, `npm run build`, then commit.
