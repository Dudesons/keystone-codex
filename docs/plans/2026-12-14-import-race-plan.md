# An import racing a peer's first edit — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** after a route import, every peer shows and exports the imported preset's objects and
markers, even when another peer's first edit was still in flight (#102).

**Architecture:** each adopted container of the route's Y.js map lives under a key that names the
`source` it was read from, by the Y.js id of that item. One helper, `adopted`, returns the current
`source`'s container. `readRoute` and `withAdopted` both ask it. Task 1 first built this with a tag in
a sibling key, and Task 2 replaces that after its review found a loss the tag left open.

**Tech Stack:** TypeScript, React 19, Y.js 13.6, y-websocket 3, Vitest 4 with jsdom, Playwright 1.62
(Chromium).

**Spec:** `docs/plans/2026-12-14-import-race-design.md`. Read it before any task.

## Global Constraints

- Every source file starts with two `// ABOUTME: ` lines.
- English in code, comments and commits.
- Comments describe the code as it is, never its history. Never remove an existing comment unless it
  became false.
- TDD: watch each new test fail for the right reason before writing the code that passes it.
- `npm test` output must be pristine: run it with `--reporter=verbose`.
- Room codes in `useRouteDoc.test.tsx` are unique across the whole file (see `SilentSocket`'s note).
- Shell: `rm` is denied. `node`, `npm` and `npx` need `export PATH="/c/Program Files/nodejs:$PATH";`
  first, in the same Bash call. One action per Bash call, and no `cd` in a compound command.
- Git: stage files by name, never with `-u` or `-A`; never `--no-verify`. Commit messages are in the
  imperative, with no prefix and a body that says why, and end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Out of scope, do not touch: `src/lib/mdt/objects.ts` (#57), `mergePull` and the other pull actions
  (#104), the `difficulty` race, the undo stack a peer's import leaves behind.
- Adoption stays in a transaction with no origin, outside undo (#97). Its tests stay unchanged.
- Test commands: one file with `npx vitest run --project app <path> --reporter=verbose`, one test with
  `-t "<name>"`; the whole suite with `npm test -- --reporter=verbose`; `npm run typecheck`;
  `npm run test:e2e`.

## Files

| File | Task | Responsibility |
| --- | --- | --- |
| `src/lib/mdt/useRouteDoc.ts` | 1, 2 | the tag, `adopted`, and who asks it; then one key per `source` |
| `src/lib/mdt/useRouteDoc.test.tsx` | 1, 2 | the race, the racing reset, the edit after the race, the importer's own edits |
| `docs/plans/2026-12-14-raid-markers-design.md`, `docs/plans/2026-08-18-mdt-object-editing-design.md` | 1, 2 | amendments |
| `e2e/fixtures.ts` | 3 | `gateRelay`, which delays what a page sends the relay |
| `e2e/markers.spec.ts` | 3 | the race between two real browsers |
| `.claude/skills/testing/SKILL.md` | 3 | the scenario's entry |

---

### Task 1: An adopted container belongs to the `source` it was read from

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (`Adopted`'s comment, `readMarkers`, `readRouteObjects`,
  `withAdopted`, `importRoute`, `reset`)
- Modify: the two design documents above
- Test: `src/lib/mdt/useRouteDoc.test.tsx`, in the `describe('An import racing a peer’s first edit')`
  that stands between `'Raid markers in the document'` and `'Undoing my own object edits'`. An
  uncommitted first version of it is in the working tree: Step 1 replaces that block whole.

**Interfaces:**
- Consumes: `editAtOnce(room, setUp, hostEdit, guestEdit, check, afterwards?)`, already in the test
  file. It makes `hostEdit` and `guestEdit` concurrent, runs `afterwards` on the merged document, then
  `check`.
- Produces, all private to `useRouteDoc.ts`: `sourceKeyOf(key: string): string`,
  `sourceTag(root: Y.Map<unknown>): string`,
  `adopted<T>(root: Y.Map<unknown>, key: string): T | undefined`,
  `forgetAdopted(root: Y.Map<unknown>, key: string): void`.

- [ ] **Step 1: Write the failing race tests**

Replace the whole `An import racing a peer’s first edit` block, its leading comment included, with:

```tsx
/**
 * A peer's first object or marker edit adopts its key while another peer imports (#102). The
 * import's delete reaches only what the importer has seen, so it leaves the container that the
 * first edit creates at the same moment.
 */
describe('An import racing a peer’s first edit', () => {
  const [a, b, c] = [packA[0], packB[0], packC[0]]
  const [keyA, keyB, keyC] = [a, b, c].map((ref) => cloneKey(ref.enemyIdx, ref.cloneIdx))

  /** A genuine MDT string for this dungeon carrying `markers`, as `mdtString` carries pulls. */
  const marking = (name: string, markers: Route['markers']) =>
    encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), markers }))
  const before = marking('Before', { [keyA]: 4 })
  const after = marking('After', { [keyB]: 2 })

  /** What `plain` carries, and a route's objects compared with it: adoption adds ids to them. */
  const plainObjects = () => luaToObjects(decodeMdtString(plain).table)
  const withoutIds = (objects: readonly MdtObject[]) => objects.map((o) => ({ ...o, id: undefined }))

  runBothFixtures('shows and exports the imported preset’s objects', () => {
    editAtOnce(
      'RACEOBJ',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => void actions.addObject(aNote('on the replaced route')),
      (actions) => void actions.importRoute(plain),
      (host, guest) => {
        for (const route of [host, guest]) {
          // Derived from the new `source`: nothing is adopted, so nothing carries an id.
          expect(route.objects).toEqual(plainObjects())
          expect(routeToLua(route).get('objects')).toEqual(decodeMdtString(plain).table.get('objects'))
        }
      },
    )
  })

  it('shows and exports the imported preset’s markers', () => {
    const assignments = (table: LuaTable) => asTable(table.get('value'))!.get('enemyAssignments')
    editAtOnce(
      'RACEMARK',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(after),
      (host, guest) => {
        for (const route of [host, guest]) {
          expect(route.markers).toEqual({ [keyB]: 2 })
          expect(assignments(routeToLua(route))).toEqual(assignments(decodeMdtString(after).table))
        }
      },
    )
  })

  runBothFixtures('leaves nothing of an imported route when the racing peer resets it', () => {
    editAtOnce(
      'RACERESET',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => {
        actions.addObject(aNote('on the replaced route'))
        actions.setMarker(c, 7)
      },
      (actions) => actions.reset(),
      (host, guest) => {
        for (const route of [host, guest]) {
          expect(route.objects).toEqual([])
          expect(route.markers).toEqual({})
        }
      },
    )
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "An import racing" --reporter=verbose`

Expected: 3 failed. The objects are `drawnHere`'s and the note, with ids, where `plain`'s five are
expected. The markers are `keyA: 4, keyC: 7` where `keyB: 2` is expected. The reset leaves the
adopted objects.

- [ ] **Step 3: Tag the container, and read it only under its own `source`**

In `useRouteDoc.ts`, add after `decodeSource`:

```ts
/** The sibling of an adopted key: the tag of the `source` its container was read from. */
const sourceKeyOf = (key: string) => `${key}Source`

/**
 * Names the value `source` holds right now: the Y.js id of its item, or `''` when there is none.
 * Every `set` creates an item, so each import has its own tag, even one of the same string, and
 * every peer reads the same one. Y.js offers no public way to an item's id.
 */
function sourceTag(root: Y.Map<unknown>): string {
  const item = root._map.get('source')
  return item && !item.deleted ? `${item.id.client}:${item.id.clock}` : ''
}

/**
 * The container of an adopted key, or `undefined` when there is none or when it was read from
 * another `source` than the current one.
 *
 * `importRoute` and `reset` delete the key, but a `Y.Map` delete removes only the value its peer has
 * seen. A container a peer creates at the same moment survives it, holding the replaced preset's
 * content, and its tag is what tells it apart (#102).
 */
function adopted<T>(root: Y.Map<unknown>, key: string): T | undefined {
  return root.get(sourceKeyOf(key)) === sourceTag(root) ? (root.get(key) as T | undefined) : undefined
}
```

In `readMarkers`, replace `const stored = root.get('markers') as MarkerMap | undefined` with
`const stored = adopted<MarkerMap>(root, 'markers')`. In `readRouteObjects`, replace
`const stored = root.get('objects') as Y.Array<ObjectMap> | undefined` with
`const stored = adopted<Y.Array<ObjectMap>>(root, 'objects')`.

In `withAdopted`, write the tag right after `root.set(spec.key, stored)`:

```ts
          root.set(sourceKeyOf(spec.key), sourceTag(root))
```

Leave the condition `if (!root.get(spec.key))` as it is for now: Step 5's tests are what prove it
wrong.

- [ ] **Step 4: Run the file and watch it pass**

Run: `npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`

Expected: every test passes, the three above included.

- [ ] **Step 5: Write the failing tests for the edit that follows the race**

Add at the end of the same `describe`:

```tsx
  runBothFixtures('applies the next object edits to the imported preset, on both peers', () => {
    editAtOnce(
      'RACEOBJNEXT',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => void actions.addObject(aNote('on the replaced route')),
      (actions) => void actions.importRoute(plain),
      (host, guest) => {
        const expected = [...plainObjects(), aNote('host'), aNote('guest')]
        expect(withoutIds(host.objects)).toEqual(withoutIds(expected))
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest) => {
        host.addObject(aNote('host'))
        guest.addObject(aNote('guest'))
      },
    )
  })

  it('applies the next marker edits to the imported preset, on both peers', () => {
    editAtOnce(
      'RACEMARKNEXT',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(after),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyA]: 1, [keyB]: 2, [keyC]: 3 })
        expect(guest.markers).toEqual(host.markers)
      },
      (host, guest) => {
        host.setMarker(a, 1)
        guest.setMarker(c, 3)
      },
    )
  })

  runBothFixtures('undoes the next object edit alone', () => {
    // The host's edit adopts the new preset, and the guest's lands in what it adopted: an undo that
    // took the adoption back would take the guest's note with it.
    editAtOnce(
      'RACEOBJUNDO',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => void actions.addObject(aNote('on the replaced route')),
      (actions) => void actions.importRoute(plain),
      (host, guest) => {
        expect(withoutIds(host.objects)).toEqual(withoutIds([...plainObjects(), aNote('guest')]))
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest) => {
        host.addObject(aNote('host'))
        guest.addObject(aNote('guest'))
        host.undo()
      },
    )
  })

  it('undoes the next marker edit alone', () => {
    editAtOnce(
      'RACEMARKUNDO',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(after),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyB]: 2, [keyC]: 3 })
        expect(guest.markers).toEqual(host.markers)
      },
      (host, guest) => {
        host.setMarker(a, 1)
        guest.setMarker(c, 3)
        host.undo()
      },
    )
  })
```

- [ ] **Step 6: Run them and watch them fail**

Run: `npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "An import racing" --reporter=verbose`

Expected: the four new tests fail, and the three from Step 1 pass. The edits land in the leftover
container, which nobody reads, so the routes show the imported preset alone.

- [ ] **Step 7: Adopt again over a leftover, and forget the tag with its key**

In `withAdopted`, replace `if (!root.get(spec.key)) {` with `if (!adopted(root, spec.key)) {`.

Add after `adopted`:

```ts
/** Deletes an adopted key and its tag, which leaves the route as one nobody has edited. */
function forgetAdopted(root: Y.Map<unknown>, key: string): void {
  root.delete(key)
  root.delete(sourceKeyOf(key))
}
```

In `importRoute` and in `reset`, replace `root.delete('objects')` with
`forgetAdopted(root, 'objects')`, and `root.delete('markers')` with `forgetAdopted(root, 'markers')`.
No test can tell whether a tag without a container is still there: the hook exposes no document, and
nothing reads such a tag.

- [ ] **Step 8: Run the file and watch it pass**

Run: `npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`

Expected: every test passes, the seven of this `describe` and #97's undo tests included.

- [ ] **Step 9: Make the comments true**

In `useRouteDoc.ts`:

1. `Adopted`, second paragraph. After "an adopted key is a reading of the previous preset and must not
   outlive it.", add: "Their delete misses a container a peer creates at the same moment, so each
   container also records which `source` it was read from, and one read from another counts as
   absent: see `adopted`."
2. `Adopted`, third paragraph. Replace "goes through `withAdopted`, so adoption, undo and the
   deletions above keep one shape." with "goes through `withAdopted`, `adopted` and `forgetAdopted`,
   so adoption, undo and the deletions above keep one shape."
3. `Adopted`, last paragraph. Replace "A level picked while a peer imports survives the import: its
   delete removes only the value the importer had seen, so" with "It records no `source`, so a level
   picked while a peer imports survives the import: its delete removes only the value the importer had
   seen, and".
4. `withAdopted`, first paragraph. Replace "creating it from `source` on the first call. Sets the key
   in the document before `adopt` fills it." with "creating it from `source` on the first call, and
   again over a container read from another `source`. Sets the key in the document before `adopt`
   fills it."
5. `importRoute`, the comment above the `objects` deletion. Replace its last sentence, from "Deleting
   it here, in the same transaction, means a peer can never observe" to "never adopted at all.", with:
   "Deleting it here, in the same transaction, sends `objects` back to being derived from the new
   `source`, exactly as it would for a document that had never adopted at all. An array a peer adopts
   at this same moment escapes the delete, and `adopted` keeps it out of the new route."

Wrap each at the width of the lines around it.

- [ ] **Step 10: Amend the earlier designs**

In `docs/plans/2026-12-14-raid-markers-design.md`, decision 3, add to the end of the
"**`importRoute` and `reset` delete the key**" bullet:

```markdown
  The deletion misses a map a peer adopts at the same moment, so a map also records which `source` it
  was read from (amended on 2026-12-15, #102: `2026-12-14-import-race-design.md`).
```

In `docs/plans/2026-08-18-mdt-object-editing-design.md`, decision 9, replace the bullet that starts
"An import that races a peer's first edit" with:

```markdown
- An import that raced a peer's first edit could keep the previous preset's array, under the
  one-transaction design and this one alike. An adopted array now records which `source` it was read
  from, which closes that race (amended on 2026-12-15, #102: `2026-12-14-import-race-design.md`).
```

- [ ] **Step 11: Run everything**

Run: `npm run typecheck`, then `npm test -- --reporter=verbose`.

Expected: both exit 0, with no warning in the output beyond the lines the `testing` skill records.

- [ ] **Step 12: Commit**

Stage the four files by name, then commit with this message:

```
Keep a peer's racing first edit out of an imported route

An import deletes the adopted objects and markers, but a Y.Map delete removes
only the value its peer has seen. A first edit made at the same moment creates
the key out of the importer's sight, so the replaced route's content survived
under the new preset, on screen and in the exported string (#102).

Each adopted container now records which source it was read from. One read from
another source counts as absent: the route derives from the new preset, and the
next edit adopts that preset over the leftover.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 2: One key per `source`, so containers never compete

Task 1's review found that its sibling tag hides an old container without keeping it from winning the
key. When the importer edits the new route before hearing of the racing first edit, and the other
peer's client id is higher, the importer's edits are lost on both peers. This task puts each container
under a key named by its `source` (decision 1 of the spec) and corrects what Task 1 left untidy.

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`
- Modify: `docs/plans/2026-12-14-raid-markers-design.md`,
  `docs/plans/2026-08-18-mdt-object-editing-design.md` (Task 1's amendments)
- Test: `src/lib/mdt/useRouteDoc.test.tsx`, in `describe('An import racing a peer’s first edit')`. The
  `it.each` titled `'keeps what the importer marked since, when the racing peer’s client id is %s'` is
  already in the working tree, uncommitted. Keep it.

**Interfaces:**
- Consumes: `editAtOnce`, with the `ids: PeerIds` it hands each edit; `sourceTag`, `adopted`,
  `forgetAdopted` from Task 1.
- Produces, private to `useRouteDoc.ts`: `isAdoptedKey(name: string | null | undefined, key: string):
  boolean`, `adoptedKey(root: Y.Map<unknown>, key: string): string`. `adopted` and `forgetAdopted`
  keep their signatures. `sourceKeyOf` goes. Task 3 breaks `sourceTag` on purpose to see its scenario
  fail.

- [ ] **Step 1: Watch the importer's edits get lost**

Run: `npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "keeps what the importer" --reporter=verbose`

Expected: "is higher" fails, with `{ '1:2': 2 }` received where `{ '1:1': 1, '1:2': 2 }` is expected.
"is lower" passes.

- [ ] **Step 2: Name each container's key by its `source`**

In `useRouteDoc.ts`, replace `sourceKeyOf` and its comment with:

```ts
/** Whether `name` is the key of a container of `key`'s, whichever `source` it was read from. */
const isAdoptedKey = (name: string | null | undefined, key: string) => name?.startsWith(`${key}@`) ?? false
```

`undoMayDelete` uses it and is defined above, which is fine: it runs long after the module has loaded.
There, replace `objects._item?.parentSub !== 'objects'` with
`!isAdoptedKey(objects._item?.parentSub, 'objects')`.

Keep `sourceTag` as it is. Replace `adopted` and `forgetAdopted`, comments included, with:

```ts
/** The key that holds the container of `key` read from the current `source`. */
const adoptedKey = (root: Y.Map<unknown>, key: string) => `${key}@${sourceTag(root)}`

/**
 * The container of an adopted key read from the current `source`, or `undefined` when no edit has
 * adopted it yet.
 *
 * Each `source` has its own key because `importRoute` and `reset` cannot delete what they have not
 * seen: a container a peer creates at the same moment survives them, holding the replaced preset's
 * content (#102). Under its own key it is never read again, and it never competes with the container
 * of the new `source`, which Y.js would settle by client id, losing one of the two whole.
 */
function adopted<T>(root: Y.Map<unknown>, key: string): T | undefined {
  return root.get(adoptedKey(root, key)) as T | undefined
}

/** Deletes every container of an adopted key this peer has seen, whichever `source` it was read from. */
function forgetAdopted(root: Y.Map<unknown>, key: string): void {
  for (const name of [...root.keys()]) if (isAdoptedKey(name, key)) root.delete(name)
}
```

In `withAdopted`, replace the two lines that set the container and its tag with
`root.set(adoptedKey(root, spec.key), stored)`, and replace `fn(root.get(spec.key) as T)` with
`fn(adopted<T>(root, spec.key)!)`.

- [ ] **Step 3: Run the file and watch it pass**

Run: `npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`

Expected: every test passes. `'keeps a stroke drawable when whoever won two moves at once undoes'` is
the one that proves `undoMayDelete` still recognises a stored object.

- [ ] **Step 4: Cover an import of the same string**

Add after `'shows and exports the imported preset’s markers'`:

```tsx
  it('drops the racing edit even when the same preset is imported again', () => {
    editAtOnce(
      'RACESAME',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(before),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyA]: 4 })
        expect(guest.markers).toEqual(host.markers)
      },
    )
  })
```

It passes at once, so prove that it can fail: temporarily make `sourceTag` return
`(root.get('source') as string | undefined) ?? ''`, run `-t "An import racing"`, and see this test fail
alone, with `keyC: 7` received too. Put `sourceTag` back.

- [ ] **Step 5: Make the comments true**

1. Restore the space in `const refKey = (ref: CloneRef) => …`.
2. `Adopted`, second paragraph: replace from "Their delete misses" to the end of the paragraph with
   "Their delete misses a container a peer creates at the same moment, so each container lives under a
   key that names the `source` it was read from, and only the current one's is read: see `adopted`."
3. `Adopted`, last paragraph: replace "It records no `source`, so a level" with "Its key names no
   `source`, so a level".
4. `Adopted`, the `create` member: replace "An empty instance, set under `key` before `adopt` fills
   it." with "An empty instance, set in the document before `adopt` fills it."
5. `withAdopted`, first paragraph: replace "creating it from `source` on the first call, and again
   over a container read from another `source`." with "creating it from `source` on the first call
   since that `source` was set."
6. `importRoute`, replace the whole comment above `forgetAdopted(root, 'objects')` with:

```ts
          // An adopted array is only ever a reading of the *previous* `source`. Read against this
          // one, an entry whose `from` happened to collide with one of the new preset's own keys
          // would be claimed and silently synthesised over that preset's own object. The `set` of
          // `source` above already hides the array, whose key names the `source` it was read from:
          // `objects` goes back to being derived, exactly as it would for a document that had never
          // adopted at all. Deleting it here only keeps the document from carrying it further.
```

   and the one above `forgetAdopted(root, 'markers')` with
   `// The same holds for adopted markers.`
7. `reset`, replace the comment above `forgetAdopted(root, 'objects')` with:

```ts
          // As in `importRoute`, an adopted array is a reading of a `source` that no longer exists
          // after this. Here the delete is more than cleanup: on a route that never had a `source`,
          // the key names none before and after, and only the delete empties the route.
```

8. Wrap every comment line you touched at the width of the lines around it, about 100 characters. One
   line that Task 1 left in `Adopted`'s third paragraph is 141 characters long: wrap it too.
9. Read the other comments in the file that mention the `objects` or `markers` key, and correct any
   that this task made false. Leave the rest alone.

- [ ] **Step 6: Correct the amendments**

In `2026-12-14-raid-markers-design.md`, decision 3, replace "so a map also records which `source` it
was read from" with "so a map lives under a key that names the `source` it was read from".

In `2026-08-18-mdt-object-editing-design.md`, decision 9, replace "An adopted array now records which
`source` it was read from, which closes that race" with "An adopted array now lives under a key that
names the `source` it was read from, which closes that race".

Wrap both as the lines around them.

- [ ] **Step 7: Run everything**

Run: `npm run typecheck`, then `npm test -- --reporter=verbose`.

Expected: both exit 0, with no warning in the output beyond the lines the `testing` skill records.

- [ ] **Step 8: Commit**

Stage the four files by name, then commit with this message:

```
Give each source its own adopted objects and markers

Tagging an adopted container hid a replaced route's leftovers, but they still
shared one key with the new route's. When the importer edited before hearing of
the racing first edit, Y.js kept the container of the higher client id, and
everything the importer had done could vanish on both peers (#102).

Each container now lives under a key that names the source it was read from. The
two never compete, and only the current source's is read.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 3: The race between two real browsers

**Files:**
- Modify: `e2e/fixtures.ts` (add `gateRelay`)
- Modify: `e2e/markers.spec.ts`
- Modify: `.claude/skills/testing/SKILL.md` (the End-to-end row of the coverage table)

**Interfaces:**
- Consumes: `sourceTag` in `src/lib/mdt/useRouteDoc.ts`, from Task 1; `RELAY` from `e2e/urls.ts`.
- Produces: `gateRelay(page: Page): Promise<{ hold(): void; release(): void }>`.

- [ ] **Step 1: Add the gate**

In `e2e/fixtures.ts`, change the import to `import { APP, RELAY } from './urls'` and add after
`newParticipant`:

```ts
/**
 * A gate on what a page sends the relay: from `hold` to `release`, its messages wait, then leave in
 * order. Two pages held while both edit have each edited before hearing of the other, which no
 * timing could promise.
 *
 * The socket, the relay and every message are real. Only the delivery is late, as on a slow network.
 * Call it before the page opens its session: it sees only the sockets opened after it.
 */
export async function gateRelay(page: Page) {
  let waiting: (() => void)[] | null = null
  await page.routeWebSocket(
    (url) => url.host === new URL(RELAY).host,
    (socket) => {
      const relay = socket.connectToServer()
      socket.onMessage((message) => {
        if (waiting) waiting.push(() => relay.send(message))
        else relay.send(message)
      })
    },
  )
  return {
    hold: () => {
      waiting ??= []
    },
    release: () => {
      const messages = waiting ?? []
      waiting = null
      for (const send of messages) send()
    },
  }
}
```

- [ ] **Step 2: Write the scenario**

In `e2e/markers.spec.ts`, import `gateRelay` too, and add below `MARKERS`:

```ts
/** A second real export of the same dungeon: no marker, and eleven drawings. */
const DRAWN = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-strokes.txt', 'utf8').trim()
const DRAWINGS = 11
```

Below `markerOn`, add the drawings' locator, split `importString`, and lift out of the second test the
two pieces the new one shares:

```ts
/** Every stroke and note the map draws. */
const drawingsOn = (page: Page) => page.locator('[data-testid^="stroke-"], [data-testid^="note-pin-"]')

async function pasteString(page: Page, mdt: string) {
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await pasteString(page, mdt)
}

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

/**
 * The unmarked blip nearest the middle of the map, as `layout.spec.ts` picks one: the first in the
 * document sits under a neighbouring blip, which would take the click.
 */
const unmarkedBlip = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-map-viewport]')!.getBoundingClientRect()
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    const distance = (el: Element) => {
      const r = el.getBoundingClientRect()
      return Math.hypot(r.left + r.width / 2 - centre.x, r.top + r.height / 2 - centre.y)
    }
    const marked = new Set(
      [...document.querySelectorAll('[data-marker-clone]')].map((el) => el.getAttribute('data-marker-clone')),
    )
    const [nearest] = [...document.querySelectorAll('[data-clone]')]
      .filter((el) => !marked.has(el.getAttribute('data-clone')))
      .sort((a, b) => distance(a) - distance(b))
    return nearest.getAttribute('data-clone')!
  })
```

In `'a marker set in one browser reaches the other, and leaves in the MDT string'`, replace the link
and room lines with `const room = await roomOf(page)`, and the `page.evaluate` that picks the blip,
with its comment, with `const key = await unmarkedBlip(page)`. Nothing else in that test changes.

Add at the end of the file:

```ts
test('an import wins over a first marker set at the same moment in another browser', async ({ page, browser }) => {
  const markerGate = await gateRelay(page)
  await importString(page, SLUG, EXPORT)
  await openSession(page, SLUG, 'Marker')
  const room = await roomOf(page)

  const importerContext = await newParticipant(browser)
  const importer = await importerContext.newPage()
  const importerGate = await gateRelay(importer)
  await acceptInvitation(importer, SLUG, room, 'Importer')
  await expect(markersOn(importer)).toHaveCount(Object.keys(MARKERS).length)

  markerGate.hold()
  importerGate.hold()

  await page.getByRole('button', { name: 'Raid marker', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await page.locator(`[data-clone="${await unmarkedBlip(page)}"]`).click()
  await expect(markersOn(page)).toHaveCount(Object.keys(MARKERS).length + 1)

  await pasteString(importer, DRAWN)
  await expect(drawingsOn(importer)).toHaveCount(DRAWINGS)
  // The import is still held back, so the two edits are concurrent.
  await expect(drawingsOn(page)).toHaveCount(0)

  markerGate.release()
  importerGate.release()

  // The import has reached the first browser. Messages keep their order, so once the name given
  // after it reaches the second, the marker set before it has too. Without that, the second browser
  // would show no marker simply because nothing had arrived.
  await expect(drawingsOn(page)).toHaveCount(DRAWINGS)
  await page.getByPlaceholder('Route name').fill('After the race')
  await expect(importer.getByPlaceholder('Route name')).toHaveValue('After the race')

  for (const peer of [page, importer]) {
    await expect(markersOn(peer)).toHaveCount(0)
    await expect(drawingsOn(peer)).toHaveCount(DRAWINGS)
  }

  // What leaves is the imported route: a third browser, with no session, reads it back.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  // The clipboard still holds the share link until the write lands. An MDT string starts with `!`.
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^!/)
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, SLUG, exported)
  await expect(drawingsOn(reader)).toHaveCount(DRAWINGS)
  await expect(markersOn(reader)).toHaveCount(0)

  await importerContext.close()
  await readerContext.close()
})
```

- [ ] **Step 3: Watch the scenario fail without the fix**

In `src/lib/mdt/useRouteDoc.ts`, temporarily replace `sourceTag`'s body with `return ''`, which puts
every `source`'s container back under one key. TypeScript then reports `root` as unused, and the
build stops on it: write `void root` before the `return`.

Run: `npx playwright test e2e/markers.spec.ts` (it builds the app and starts the relay; allow a few
minutes, in the background).

Expected: the new scenario fails on `expect(markersOn(peer)).toHaveCount(0)`, with 9 received. The two
others pass.

Put the line back, then run `git diff --exit-code src/`. The flag only makes `git diff` exit 1 when
something differs.

Expected: exit 0, so `src/` is as Task 2 committed it.

- [ ] **Step 4: Watch it pass with the fix**

Run: `npx playwright test e2e/markers.spec.ts`

Expected: 3 passed.

- [ ] **Step 5: Record the scenario in the testing skill**

In `.claude/skills/testing/SKILL.md`, End-to-end row, after "and leaving in the copied MDT string,
which a third browser imports with the marker in place", insert: "; an import winning over the first
marker another browser set at the same moment, the two made concurrent by holding back what each page
sends the real relay (`gateRelay` in `e2e/fixtures.ts`)".

- [ ] **Step 6: Run everything**

Run: `npm run typecheck`, then `npm run test:e2e` in the background, its output redirected to a file.

Expected: both exit 0. The one line the `testing` skill records (`[WebServer] X [ERROR] Uncaught
Error: internal error`) may appear; nothing else may.

- [ ] **Step 7: Commit**

Stage the three files by name, then commit with this message:

```
Race an import against a first marker in two real browsers

The hook's tests make the two edits concurrent by pausing both sessions. This
scenario does it over the real relay, by holding back what each page sends until
both have edited, and reads the exported string back in a third browser (#102).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
