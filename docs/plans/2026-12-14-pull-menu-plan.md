# Merge, insert and clear pulls — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a pull's row offers MDT's pull menu (insert before, insert after, merge up, merge down,
clear), every peer in a session sees the result, and the exported MDT string carries it.

**Architecture:** three intent operations on the route's Y.js document (`addPull(at?)`,
`mergePull(from, into)`, `clearPull(index)`), a read that counts each clone once, and an export that
selects pull 1. A presentational `PullMenu` component opens from a `⋯` button or a right-click on
the row; `RoutePanel` maps each entry to an operation and to the pull made current afterwards.

**Tech Stack:** React 19, TypeScript, Y.js, Vitest 4 (`app` project, node and jsdom), Testing
Library, Playwright.

**Spec:** [`docs/plans/2026-12-14-pull-menu-design.md`](2026-12-14-pull-menu-design.md). Read it
before any task: it holds the MDT citations and the reasons behind each decision.

## Global Constraints

- **Where.** Work only in the worktree
  `C:/Users/damien/claude_perso/keystone-codex/.claude/worktrees/pull-menu-89`, on branch
  `pull-menu-89`. Never `cd` to the main checkout, never switch its branch, never `git stash`.
- **Shell.** Prefix every `node`/`npm`/`npx` command with `export PATH="/c/Program Files/nodejs:$PATH";`
  and every `gh` command with `export PATH="/c/Program Files/GitHub CLI:$PATH";`. `rm` is denied:
  use the Write tool or `git rm`. Never pass a `gh` body through a heredoc: write it to a file and
  use `--body-file`.
- **Install once.** The worktree starts with no `node_modules`: run `npm ci` before the first test.
- **Language.** Code, comments, test names and commits in English. Every new file starts with two
  `// ABOUTME: ` lines. Every UI string goes in both `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`;
  the French entry labels are MDT's own, from its `Locales/frFR.lua:651-659`.
- **No undo.** The pull operations pass no origin to `doc.transact` (they go through `withPulls`),
  so they stay out of Ctrl+Z, as `removePull` and `movePull` do. Do not touch `withAdopted`, the
  `UndoManager` or the `OBJECT_EDIT` / `MARKER_EDIT` origins.
- **Tests.** No mocks. `RoutePanel` tests pass the file's `recorder()` in place of the actions, as
  `.claude/skills/testing/SKILL.md` describes. Test output must be pristine: check with
  `npx vitest run --reporter=verbose` before claiming a task green.
- **Commits.** Stage files by name (never `git add -u` or `-A`). Imperative subject, no `feat:`
  prefix; the body says why. End every message with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`.
- **Comments.** Never remove an existing comment unless it has become false; update it instead.

## File map

| File | Change |
| --- | --- |
| `src/lib/mdt/route.ts` | `routeToLua` writes `value.selection = {1}`; new pure `insertColor` |
| `src/lib/mdt/useRouteDoc.ts` | `addPull(at?)`, `mergePull`, `clearPull`; `readRoute` reads each clone once |
| `src/components/route/PullMenu.tsx` | New: the `⋯` button and its entries |
| `src/components/route/RoutePanel.tsx` | Mounts a `PullMenu` per row, right-click, maps entries to operations |
| `src/lib/i18n/en.ts`, `fr.ts` | Six strings |
| `src/lib/mdt/codec.test.ts`, `route.test.ts`, `useRouteDoc.test.tsx` | Unit tests |
| `src/components/route/PullMenu.test.tsx`, `RoutePanel.test.tsx` | Integration tests |
| `e2e/pulls.spec.ts` | New end-to-end scenario |
| `README.md`, `.claude/skills/testing/SKILL.md` | What the route tab offers; what the suites cover |

---

### Task 1: The export selects pull 1

**Files:**
- Modify: `src/lib/mdt/route.ts` (the module comment, lines 4-13, and `routeToLua`, around line 171)
- Test: `src/lib/mdt/codec.test.ts` (the `MDT route` describe, after the test
  `still writes an empty enemyAssignments for a preset that never carried one`)

**Interfaces:**
- Produces: `routeToLua(route).get('value').get('selection')` is the Lua table `{ [1] = 1 }`, a
  `Map([[1, 1]])`, on every export.

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/codec.test.ts`, inside `describe('MDT route', …)`, after the test
`still writes an empty enemyAssignments for a preset that never carried one`, add:

```ts
  it('selects pull 1 on export, even for a preset that carried no selection', () => {
    const out = asTable(routeToLua(luaToRoute(preset)).get('value'))!
    expect(out.get('currentPull')).toBe(1)
    expect(out.get('selection')).toEqual(seq(1))
  })

  runDrawn('replaces the selection MDT exported with pull 1, which every route has', () => {
    // MDT reads the current pull from the selection's last entry, not from `currentPull`
    // (`Modules/Pulls.lua:78-81`), and loading a preset never corrects a selection naming a pull
    // that is gone (`Modules/Presets.lua:204-210`). This export selects its pull 10 of 14; three
    // pulls are kept, as deleting or merging would leave them.
    const preset = decodeMdtString(drawn).table
    expect(asTable(preset.get('value'))!.get('selection')).toEqual(seq(10))
    const route = luaToRoute(preset)
    const out = asTable(routeToLua({ ...route, pulls: route.pulls.slice(0, 3) }).get('value'))!
    expect(out.get('currentPull')).toBe(1)
    expect(out.get('selection')).toEqual(seq(1))
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/codec.test.ts -t "selection"`
Expected: both FAIL. The first gets `undefined` for `selection`, the second `Map { 1 => 10 }`.

- [ ] **Step 3: Write the export**

In `src/lib/mdt/route.ts`, `routeToLua`, replace:

```ts
  value.set('currentPull', 1)
```

with:

```ts
  value.set('currentPull', 1)
  // MDT reads the current pull from the selection's last entry, not from `currentPull`
  // (`Modules/Pulls.lua:78-81`), and loading a preset never corrects a selection that names a
  // pull since deleted or merged (`Modules/Presets.lua:204-210`). Both name pull 1, which every
  // route has.
  const selection: LuaTable = new Map([[1, 1]])
  value.set('selection', selection)
```

In the module comment at the top of the file, replace:

```ts
 * An MDT preset carries far more than pulls: drawings, notes, rift offsets, assignments. We keep
 * the original Lua table and rewrite only `value.pulls`, `objects`, `difficulty` once a level is
 * picked and, where a marker changed, `value.enemyAssignments`; everything else rides through
 * untouched.
```

with:

```ts
 * An MDT preset carries far more than pulls: drawings, notes, rift offsets, assignments. We keep
 * the original Lua table and rewrite only `value.pulls`, `value.currentPull` and `value.selection`
 * (both name pull 1), `objects`, `difficulty` once a level is picked and, where a marker changed,
 * `value.enemyAssignments`; everything else rides through untouched.
```

- [ ] **Step 4: Run the codec and route tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/`
Expected: PASS, every test in the folder. If another test compared a whole exported `value`
and now fails on `selection`, update its expectation to include `selection` and say so in the
commit body.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/route.ts src/lib/mdt/codec.test.ts
git commit -m "Select pull 1 in the exported string, as currentPull already says

MDT reads the current pull from value.selection, not from currentPull,
and never corrects a selection naming a pull that is gone. We wrote
currentPull = 1 and let the imported selection ride through, so a route
whose pulls were deleted could leave saying two different things, and
merging pulls would make that common.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: An inserted pull's colour

**Files:**
- Modify: `src/lib/mdt/route.ts` (after `nextColor`, around line 65)
- Test: `src/lib/mdt/route.test.ts` (new describe after `Pull colours`)

**Interfaces:**
- Produces: `export function insertColor(colors: string[], at: number): string` in `route.ts`.
  `colors` are the current pulls' colours in order; `at` is the index the new pull will take,
  `0..colors.length`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/route.test.ts`, add `insertColor` to the import from `./route` (alphabetical
order, after `forcesStanding`), then add after `describe('Pull colours', …)`:

```ts
describe('insertColor', () => {
  /** A route coloured by position, as MDT colours one and as adding a pull always has. */
  const positional = (n: number) => Array.from({ length: n }, (_, i) => nextColor(i))

  it('gives a pull added at the end the next colour, as adding one always has', () => {
    expect(insertColor(positional(3), 3)).toBe(nextColor(3))
  })

  it('never gives an insert the colour of the pull it pushes down', () => {
    // `nextColor(1)` is the second pull's own colour, and the pull before has `nextColor(0)`.
    expect(insertColor(positional(3), 1)).toBe(nextColor(2))
  })

  it('never gives an insert at the top the colour of the first pull', () => {
    expect(insertColor(positional(2), 0)).toBe(nextColor(1))
  })

  it('skips the colour of the pull before as well', () => {
    // The last pull happens to carry the colour the end of the route would get.
    expect(insertColor([nextColor(0), nextColor(2)], 2)).toBe(nextColor(3))
  })

  it('skips both neighbours when they hold consecutive colours of the palette', () => {
    expect(insertColor([nextColor(1), nextColor(2)], 1)).toBe(nextColor(3))
  })

  it('wraps past the end of the palette', () => {
    // Between the palette's last two colours, both taken: the search wraps to the first.
    expect(insertColor(PULL_COLORS, PULL_COLORS.length - 1)).toBe(PULL_COLORS[0])
  })

  it('never repeats either neighbour, wherever the pull goes', () => {
    const colors = positional(20)
    for (let at = 0; at <= colors.length; at++) {
      const color = insertColor(colors, at)
      expect(color).not.toBe(colors[at - 1])
      expect(color).not.toBe(colors[at])
    }
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/route.test.ts -t "insertColor"`
Expected: FAIL, `insertColor is not a function`.

- [ ] **Step 3: Write `insertColor`**

In `src/lib/mdt/route.ts`, right after `nextColor`:

```ts
/**
 * The colour of a pull inserted at `at`, given the colours of the pulls already there, in order.
 *
 * The palette's colour from `nextColor(at)` on, skipping any that the pull before (`colors[at - 1]`)
 * or the pull it pushes down (`colors[at]`) already has. `nextColor(at)` alone would give an insert
 * into a route coloured by position the very colour of the pull it pushes down, and the map would
 * draw two neighbouring outlines alike. At the end of such a route the answer is `nextColor(at)`,
 * the colour adding a pull has always given. The palette holds 15 colours and a pull 2 neighbours,
 * so the search always ends.
 */
export function insertColor(colors: string[], at: number): string {
  const neighbours = new Set([colors[at - 1], colors[at]])
  let step = 0
  while (neighbours.has(nextColor(at + step))) step++
  return nextColor(at + step)
}
```

- [ ] **Step 4: Run the tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/route.ts src/lib/mdt/route.test.ts
git commit -m "Choose an inserted pull's colour apart from its neighbours'

Inserting a pull before another would otherwise take the colour of the
pull it pushes down, and the map would draw two neighbouring outlines
alike. At the end of a route the rule gives the colour adding a pull
always gave.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Insert a pull at a position

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (`RouteActions.addPull`, around line 264; the `addPull`
  action, around line 692; the import from `./route`, line 22)
- Test: `src/lib/mdt/useRouteDoc.test.tsx` (helpers near line 98; `Editing pulls` describe)

**Interfaces:**
- Consumes: `insertColor(colors: string[], at: number): string` from Task 2.
- Produces: `RouteActions.addPull(at?: number): void`. Also the test helper
  `twoPeers(room, setUp)` and the constant `packC`, which Tasks 4 to 6 reuse.

- [ ] **Step 1: Add the test helpers**

In `src/lib/mdt/useRouteDoc.test.tsx`, add `type RouteActions` to the import from `./useRouteDoc`:

```ts
import { randomRoomCode, roomName, useRouteDoc, type RouteActions } from './useRouteDoc'
```

After `const packB = packs[1].members`, add:

```ts
const packC = packs[2].members
```

After `const firstPullKeys = …`, add:

```ts
/**
 * Two peers in one room: a host whose route `setUp` builds before it opens the room, and a guest
 * caught up with it. Room codes must stay unique across the file: see `SilentSocket`.
 */
async function twoPeers(room: string, setUp: (actions: RouteActions) => void) {
  const host = mount()
  act(() => setUp(host.result.current.actions))
  act(() => host.result.current.joinRoom(room, 'host'))
  const guest = mount()
  act(() => guest.result.current.joinRoom(room, 'guest'))
  const expected = host.result.current.route.pulls
  await waitFor(() => expect(guest.result.current.route.pulls).toEqual(expected))
  return { host, guest }
}
```

- [ ] **Step 2: Write the failing tests**

In `describe('Editing pulls', …)`, after the test `adds a pull and gives it the next colour in the
palette`, add:

```ts
  it('inserts an empty pull before another, which moves down a place', () => {
    const { result } = mount()
    act(() => {
      result.current.actions.addPull()
      result.current.actions.toggleClones(0, packA)
      result.current.actions.toggleClones(1, packB)
    })

    act(() => result.current.actions.addPull(1))

    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(3)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf(packA))
    expect(pulls[1].clones).toEqual([])
    expect(keysOf(pulls[2].clones)).toEqual(keysOf(packB))
  })

  it('gives an inserted pull a colour neither neighbour has', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.addPull(1))
    // `nextColor(1)` belongs to the pull pushed down, `nextColor(0)` to the one before.
    const [before, inserted, after] = result.current.route.pulls
    expect(inserted.color).toBe(nextColor(2))
    expect(inserted.color).not.toBe(before.color)
    expect(inserted.color).not.toBe(after.color)
  })

  it('inserts at the top', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.addPull(0))
    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(keysOf(result.current.route.pulls[1].clones)).toEqual(keysOf(packA))
  })

  it('keeps a position outside the list inside it', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.addPull(42))
    act(() => result.current.actions.addPull(-1))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(3)
    expect(pulls[0].clones).toEqual([])
    expect(keysOf(pulls[1].clones)).toEqual(keysOf(packA))
    expect(pulls[2].clones).toEqual([])
  })

  it('inserts a pull for every peer in the session', async () => {
    const { host, guest } = await twoPeers('PULLINSERT', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    act(() => host.result.current.actions.addPull(1))

    await waitFor(() => expect(guest.result.current.route.pulls).toHaveLength(3))
    expect(guest.result.current.route.pulls[1].clones).toEqual([])
    expect(keysOf(guest.result.current.route.pulls[2].clones)).toEqual(keysOf(packB))
    host.unmount()
    guest.unmount()
  })
```

- [ ] **Step 3: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "Editing pulls"`
Expected: the five new tests FAIL (the pull lands at the end whatever `at` says), and TypeScript
flags `addPull(1)` once `tsc` runs. The existing tests still PASS.

- [ ] **Step 4: Write `addPull(at?)`**

In `src/lib/mdt/useRouteDoc.ts`, add `insertColor` to the import from `./route`:

```ts
import { DEFAULT_ROUTE_NAME, insertColor, luaToRoute, nextColor, routeToLua, type Pull, type Route } from './route'
```

In `RouteActions`, replace `addPull(): void` with:

```ts
  /**
   * Adds an empty pull at `at`, at the end by default, in a colour neither neighbour has. A
   * position outside the list is kept inside it. MDT's `AddPull(index)` (`Modules/Pulls.lua:327`).
   */
  addPull(at?: number): void
```

Replace the `addPull` action:

```ts
      addPull: () => withPulls((pulls) => pulls.push([makePull(nextColor(pulls.length))])),
```

with:

```ts
      addPull: (at) =>
        withPulls((pulls) => {
          const index = at === undefined ? pulls.length : Math.max(0, Math.min(at, pulls.length))
          const colors = pulls.toArray().map((pull) => pull.get('color') as string)
          pulls.insert(index, [makePull(insertColor(colors, index))])
        }),
```

- [ ] **Step 5: Run the file and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx`
Expected: PASS, including `adds a pull and gives it the next colour in the palette`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error. `RoutePanel.test.tsx`'s recorder casts through `unknown`, so it compiles.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Add a pull at any position, not only at the end

MDT's Insert before and Insert after are AddPull(index). The route
document only appended, so a pull could not be put between two others
without adding it last and moving it up one step at a time.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Merge one pull into another

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (`RouteActions`, after `movePull`; the actions, after
  `movePull`)
- Test: `src/lib/mdt/useRouteDoc.test.tsx` (new describe `Merging pulls`, after `Assigning clones`)

**Interfaces:**
- Consumes: `twoPeers`, `packC` from Task 3.
- Produces: `RouteActions.mergePull(from: number, into: number): void`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/useRouteDoc.test.tsx`, after `describe('Assigning clones', …)`, add:

```ts
describe('Merging pulls', () => {
  /** Three pulls holding packs A, B and C, coloured by position. */
  const threePulls = () => {
    const mounted = mount()
    act(() => {
      const { actions } = mounted.result.current
      actions.addPull()
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
      actions.toggleClones(2, packC)
    })
    return mounted
  }

  it('merges a pull down: the pull below takes its clones and keeps its own colour', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(0, 1))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(2)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf([...packA, ...packB]))
    expect(pulls[0].color).toBe(nextColor(1))
    expect(keysOf(pulls[1].clones)).toEqual(keysOf(packC))
  })

  it('merges a pull up: the pull above takes its clones and keeps its own colour', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(2, 1))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(2)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf(packA))
    expect(keysOf(pulls[1].clones)).toEqual(keysOf([...packB, ...packC]))
    expect(pulls[1].color).toBe(nextColor(1))
  })

  it('merges any two pulls, not only neighbours', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(0, 2))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(2)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf(packB))
    expect(keysOf(pulls[1].clones)).toEqual(keysOf([...packA, ...packC]))
    expect(pulls[1].color).toBe(nextColor(2))
  })

  it('ignores a pull merged into itself', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(1, 1))
    expect(result.current.route.pulls).toHaveLength(3)
    expect(keysOf(result.current.route.pulls[1].clones)).toEqual(keysOf(packB))
  })

  it('ignores an index outside the list', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(2, 3))
    act(() => result.current.actions.mergePull(-1, 0))
    expect(result.current.route.pulls).toHaveLength(3)
  })

  it('merges for every peer in the session', async () => {
    const { host, guest } = await twoPeers('PULLMERGE', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    act(() => host.result.current.actions.mergePull(0, 1))

    await waitFor(() => expect(guest.result.current.route.pulls).toHaveLength(1))
    expect(firstPullKeys(guest.result.current.route)).toEqual(keysOf([...packA, ...packB]))
    host.unmount()
    guest.unmount()
  })

  it('keeps a pack a peer adds to the destination while the merge happens', async () => {
    const { host, guest } = await twoPeers('PULLMERGEADD', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    // One act: neither peer has seen the other's edit when it makes its own. Rebuilding the merged
    // pull, rather than pouring into the destination, would lose pack C here.
    act(() => {
      host.result.current.actions.mergePull(0, 1)
      guest.result.current.actions.toggleClones(1, packC)
    })

    const merged = keysOf([...packA, ...packB, ...packC])
    await waitFor(() => expect(firstPullKeys(host.result.current.route)).toEqual(merged))
    await waitFor(() => expect(firstPullKeys(guest.result.current.route)).toEqual(merged))
    expect(host.result.current.route.pulls).toHaveLength(1)
    host.unmount()
    guest.unmount()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "Merging pulls"`
Expected: FAIL, `result.current.actions.mergePull is not a function`.

- [ ] **Step 3: Write `mergePull`**

In `RouteActions`, after `movePull(index: number, delta: number): void`, add:

```ts
  /**
   * Merges pull `from` into pull `into`: `into` takes `from`'s clones and keeps its own colour, and
   * `from` goes, so the merged pull ends where the upper of the two was. That is MDT's merge
   * (`Modules/Pulls.lua:212-270`), which keeps the destination's colour. Does nothing for an index
   * outside the list, or for a pull merged into itself.
   */
  mergePull(from: number, into: number): void
```

In the actions, after `movePull`, add:

```ts
      mergePull: (from, into) =>
        withPulls((pulls) => {
          const inRange = (i: number) => i >= 0 && i < pulls.length
          if (from === into || !inRange(from) || !inRange(into)) return
          // Poured into the destination's own array rather than rebuilt as `movePull` rebuilds:
          // a pack a peer adds to the destination meanwhile survives, and the destination's
          // colour stays without anything choosing it. A peer merging the destination the other
          // way at the same moment deletes the pull this pours into, and both pulls' clones are
          // lost: the same family as a peer deleting a pull someone else is editing.
          const moving = (pulls.get(from).get('clones') as Y.Array<string>).toArray()
          ;(pulls.get(into).get('clones') as Y.Array<string>).push(moving)
          pulls.delete(from, 1)
        }),
```

- [ ] **Step 4: Run the file**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Merge one pull into another in the route document

Merging was only possible by clicking every pack of one pull into the
other. The clones are poured into the destination's own array, so its
colour stays, as MDT's merge keeps it, and a pack a peer adds to it in
the meantime is not lost.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: One clone, one pull, whatever the peers do

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (`readRoute`, around line 207)
- Test: `src/lib/mdt/useRouteDoc.test.tsx` (new describe `One clone, one pull`, after `Merging pulls`)

**Interfaces:**
- Consumes: `mergePull`, `twoPeers`, `packC`.
- Produces: `route.pulls` never lists a clone twice; a clone the document holds in several places
  is read in the first pull that holds it.

- [ ] **Step 1: Write the failing test**

```ts
describe('One clone, one pull', () => {
  it('counts every clone once when two peers merge the same pull at once', async () => {
    const { host, guest } = await twoPeers('PULLMERGETWICE', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    // One act: each peer merges on its own state, so both push pack A into the destination.
    act(() => {
      host.result.current.actions.mergePull(0, 1)
      guest.result.current.actions.mergePull(0, 1)
    })
    // A later edit from each, on keys of its own: a peer that sees the other's has received the
    // merge sent before it, since one sender's updates arrive in order.
    act(() => {
      host.result.current.actions.setName('Host merged')
      guest.result.current.actions.setDifficulty(12)
    })
    await waitFor(() => expect(guest.result.current.route.name).toBe('Host merged'))
    await waitFor(() => expect(host.result.current.route.difficulty).toBe(12))

    // `keysOf` sorts but keeps duplicates, so a clone pushed twice shows twice here.
    const merged = keysOf([...packA, ...packB])
    expect(host.result.current.route.pulls).toHaveLength(1)
    expect(firstPullKeys(host.result.current.route)).toEqual(merged)
    expect(firstPullKeys(guest.result.current.route)).toEqual(merged)
    host.unmount()
    guest.unmount()
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "One clone, one pull"`
Expected: FAIL. Pack A's keys appear twice in the merged pull.

**If it passes instead, stop and report.** It would mean the two merges did not run concurrently
(the peers' channel delivered an update inside the `act`), and the test proves nothing.

- [ ] **Step 3: Read each clone once**

In `src/lib/mdt/useRouteDoc.ts`, `readRoute`, replace:

```ts
  const pullsArr = root.get('pulls') as Y.Array<PullMap> | undefined
  const pulls: Pull[] = []

  pullsArr?.forEach((pull, i) => {
    const clones = pull.get('clones') as PullShape['clones'] | undefined
    pulls.push({
      color: (pull.get('color') as string) || nextColor(i),
      clones: clones ? clones.toArray().map(parseRef) : [],
    })
  })
```

with:

```ts
  const pullsArr = root.get('pulls') as Y.Array<PullMap> | undefined
  const pulls: Pull[] = []

  // A clone belongs to one pull, and is read in the first that holds it. No write can promise
  // that between peers: two who merge the same pull at once each push its clones into the
  // destination, and two who add one pack to a pull at once each push it there. Every peer
  // converges on the same document, so every peer reads the same route from it. `toggleClones`
  // takes every copy out of the document when it removes a clone.
  const seen = new Set<string>()
  pullsArr?.forEach((pull, i) => {
    const clones = pull.get('clones') as PullShape['clones'] | undefined
    const keys: string[] = []
    for (const key of clones?.toArray() ?? []) {
      if (seen.has(key)) continue
      seen.add(key)
      keys.push(key)
    }
    pulls.push({
      color: (pull.get('color') as string) || nextColor(i),
      clones: keys.map(parseRef),
    })
  })
```

- [ ] **Step 4: Run it to see it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "One clone, one pull"`
Expected: PASS.

- [ ] **Step 5: Pin what the read means for an import and for a toggle**

Add inside `describe('One clone, one pull', …)`:

```ts
  it('shows a clone a preset lists twice once, in the first pull that lists it', () => {
    const { result } = mount()
    act(
      () =>
        void result.current.actions.importRoute(
          mdtString([
            { color: nextColor(0), clones: [...packA, packA[0]] },
            { color: nextColor(1), clones: [packA[0], ...packB] },
          ]),
        ),
    )
    const [first, second] = result.current.route.pulls
    expect(keysOf(first.clones)).toEqual(keysOf(packA))
    expect(keysOf(second.clones)).toEqual(keysOf(packB))
  })

  it('takes off every copy of a clone it toggles off', () => {
    // A guard rather than a change: `toggleClones` already removed a clone from every pull. The
    // read above relies on it, or a hidden copy would surface once the first one is taken off.
    const { result } = mount()
    act(
      () =>
        void result.current.actions.importRoute(
          mdtString([{ color: nextColor(0), clones: [...packA, packA[0]] }]),
        ),
    )
    act(() => result.current.actions.toggleClones(0, [packA[0]]))
    expect(keysOf(result.current.route.pulls[0].clones)).toEqual(keysOf(packA.slice(1)))
  })
```

The first FAILS if Step 3 is reverted (pull 1 lists `packA[0]` twice, pull 2 lists it again).
The second passes before and after Step 3: say so in the commit body.

- [ ] **Step 6: Run the whole file, verbose**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, with no warning or error printed by any test.

- [ ] **Step 7: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Read each clone once, in the first pull that holds it

Two peers merging the same pull at the same moment each push its
clones into the destination, so every clone landed there twice: the
forces counted it twice and the export wrote it twice. No write can
prevent that between peers; the read can, and every peer reads the same
document. A toggle already takes off every copy; its test is a guard.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Clear a pull

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (`RouteActions`, after `mergePull`; the actions, after
  `mergePull`)
- Test: `src/lib/mdt/useRouteDoc.test.tsx` (new describe `Clearing a pull`, after `One clone, one pull`)

**Interfaces:**
- Consumes: `twoPeers`.
- Produces: `RouteActions.clearPull(index: number): void`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('Clearing a pull', () => {
  it('empties a pull, which keeps its colour and its place', () => {
    const { result } = mount()
    act(() => {
      const { actions } = result.current
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
      actions.setPullColor(0, 'abcdef')
    })

    act(() => result.current.actions.clearPull(0))

    const [first, second] = result.current.route.pulls
    expect(first.clones).toEqual([])
    expect(first.color).toBe('abcdef')
    expect(keysOf(second.clones)).toEqual(keysOf(packB))
  })

  it('ignores an index outside the list', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.clearPull(3))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
  })

  it('clears for every peer in the session', async () => {
    const { host, guest } = await twoPeers('PULLCLEAR', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    act(() => host.result.current.actions.clearPull(0))

    await waitFor(() => expect(guest.result.current.route.pulls[0].clones).toEqual([]))
    expect(guest.result.current.route.pulls).toHaveLength(2)
    expect(keysOf(guest.result.current.route.pulls[1].clones)).toEqual(keysOf(packB))
    host.unmount()
    guest.unmount()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "Clearing a pull"`
Expected: FAIL, `result.current.actions.clearPull is not a function`.

- [ ] **Step 3: Write `clearPull`**

In `RouteActions`, after `mergePull`, add:

```ts
  /**
   * Empties a pull, which keeps its colour and its place. MDT's `ClearPull` wipes the colour too
   * (`Modules/Pulls.lua:334-340`), and with automatic colouring gives one back by position.
   */
  clearPull(index: number): void
```

In the actions, after `mergePull`, add:

```ts
      clearPull: (index) =>
        withPulls((pulls) => {
          if (index < 0 || index >= pulls.length) return
          // Emptied in place: a pack a peer adds to it meanwhile stays.
          const clones = pulls.get(index).get('clones') as Y.Array<string>
          if (clones.length > 0) clones.delete(0, clones.length)
        }),
```

- [ ] **Step 4: Run the file, verbose, and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, nothing printed but the test names.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Clear a pull in the route document

MDT's Clear Pull empties a pull and keeps it in place. The route
document could only delete one or toggle its packs off one by one.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The pull menu component and its strings

**Files:**
- Create: `src/components/route/PullMenu.tsx`
- Create: `src/components/route/PullMenu.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (after `'route.moveDown'`)

**Interfaces:**
- Produces:
  - `export type PullMenuAction = 'insertBefore' | 'insertAfter' | 'mergeUp' | 'mergeDown' | 'clear'`
  - `export default function PullMenu(props: { index: number; count: number; open: boolean; onOpenChange: (open: boolean) => void; onAction: (action: PullMenuAction) => void })`
  - The toggle button's accessible name is `t('route.pullActions')`; the open list carries
    `data-testid="pull-menu"`.
  - i18n keys `route.pullActions`, `route.insertBefore`, `route.insertAfter`, `route.mergeUp`,
    `route.mergeDown`, `route.clearPull`.

- [ ] **Step 1: Add the strings**

In `src/lib/i18n/en.ts`, after `'route.moveDown': 'Move down',`:

```ts
  'route.pullActions': 'Pull actions',
  'route.insertBefore': 'Insert before',
  'route.insertAfter': 'Insert after',
  'route.mergeUp': 'Merge up',
  'route.mergeDown': 'Merge down',
  'route.clearPull': 'Clear pull',
```

In `src/lib/i18n/fr.ts`, after `'route.moveDown': 'Descendre',` (MDT's own French for the five
entries, `Locales/frFR.lua:651-659`):

```ts
  'route.pullActions': 'Actions du pull',
  'route.insertBefore': 'Insérer avant',
  'route.insertAfter': 'Insérer après',
  'route.mergeUp': 'Fusionner vers le haut',
  'route.mergeDown': 'Fusionner vers le bas',
  'route.clearPull': 'Effacer le pull',
```

- [ ] **Step 2: Write the failing tests**

Create `src/components/route/PullMenu.test.tsx`:

```tsx
// ABOUTME: Tests a pull's menu: its entries, how it opens and closes, and the entry it reports.
// ABOUTME: Mounted alone, its open state held by a small harness the way the route panel holds it.

// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderEn, renderFr } from '../../test/render'
import PullMenu, { type PullMenuAction } from './PullMenu'

afterEach(cleanup)

/** Holds the open state as `RoutePanel` does, and records the entries chosen. */
function Harness({ index, count, chosen }: { index: number; count: number; chosen: PullMenuAction[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <p>Somewhere else</p>
      <PullMenu index={index} count={count} open={open} onOpenChange={setOpen} onAction={(a) => chosen.push(a)} />
    </div>
  )
}

const mount = (index = 1, count = 3, render: typeof renderEn = renderEn) => {
  const chosen: PullMenuAction[] = []
  render(<Harness index={index} count={count} chosen={chosen} />)
  return chosen
}

const toggle = () => screen.getByRole('button', { name: 'Pull actions' })
const menu = () => screen.getByTestId('pull-menu')
const entryNames = () => within(menu()).getAllByRole('button').map((b) => b.textContent)

describe('PullMenu', () => {
  it('stays closed until its button is pressed', () => {
    mount()
    expect(screen.queryByTestId('pull-menu')).toBeNull()
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  it("offers MDT's entries for a pull in the middle, in MDT's order", () => {
    mount(1, 3)
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge up', 'Merge down', 'Clear pull'])
  })

  it('offers no merge up on the first pull', () => {
    mount(0, 3)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge down', 'Clear pull'])
  })

  it('offers no merge down on the last pull', () => {
    mount(2, 3)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge up', 'Clear pull'])
  })

  it('offers no merge at all on a route of one pull', () => {
    mount(0, 1)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Clear pull'])
  })

  it('reports each entry under its own name, and closes once one is chosen', () => {
    const chosen = mount(1, 3)
    const labels = ['Insert before', 'Insert after', 'Merge up', 'Merge down', 'Clear pull']
    for (const label of labels) {
      fireEvent.click(toggle())
      fireEvent.click(within(menu()).getByRole('button', { name: label }))
      expect(screen.queryByTestId('pull-menu')).toBeNull()
    }
    expect(chosen).toEqual(['insertBefore', 'insertAfter', 'mergeUp', 'mergeDown', 'clear'])
  })

  it('closes when its button is pressed again', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.click(toggle())
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('puts focus on its first entry when it opens', () => {
    mount()
    fireEvent.click(toggle())
    expect(document.activeElement).toBe(within(menu()).getByRole('button', { name: 'Insert before' }))
  })

  it('closes on Escape, and gives focus back to its button', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.keyDown(within(menu()).getByRole('button', { name: 'Insert before' }), { key: 'Escape' })
    expect(screen.queryByTestId('pull-menu')).toBeNull()
    expect(document.activeElement).toBe(toggle())
  })

  it('keeps its Escape from the page, whose own Escape drops the map tool', () => {
    const reached: string[] = []
    const listen = (e: KeyboardEvent) => reached.push(e.key)
    document.addEventListener('keydown', listen)
    try {
      mount()
      fireEvent.click(toggle())
      fireEvent.keyDown(within(menu()).getByRole('button', { name: 'Insert before' }), { key: 'Escape' })
    } finally {
      document.removeEventListener('keydown', listen)
    }
    expect(reached).toEqual([])
  })

  it('closes on a press outside it', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.pointerDown(screen.getByText('Somewhere else'))
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('stays open on a press inside it', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.pointerDown(within(menu()).getByRole('button', { name: 'Merge up' }))
    expect(screen.queryByTestId('pull-menu')).not.toBeNull()
  })

  it('speaks French', () => {
    mount(1, 3, renderFr)
    fireEvent.click(screen.getByRole('button', { name: 'Actions du pull' }))
    expect(entryNames()).toEqual([
      'Insérer avant',
      'Insérer après',
      'Fusionner vers le haut',
      'Fusionner vers le bas',
      'Effacer le pull',
    ])
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/PullMenu.test.tsx`
Expected: FAIL, the module `./PullMenu` cannot be resolved.

- [ ] **Step 4: Write the component**

Create `src/components/route/PullMenu.tsx`:

```tsx
// ABOUTME: A pull's menu: insert an empty pull beside it, merge it into a neighbour, or clear it.
// ABOUTME: Says only which entry was chosen; the route panel decides what each one does.

import { useEffect, useRef } from 'react'
import { useI18n } from '../../lib/i18n/context'

export type PullMenuAction = 'insertBefore' | 'insertAfter' | 'mergeUp' | 'mergeDown' | 'clear'

interface Props {
  /** The pull's position in the route, from 0. */
  index: number
  /** How many pulls the route holds: the last one has nothing below it to merge into. */
  count: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onAction: (action: PullMenuAction) => void
}

const ENTRY_CLASS =
  'block w-full whitespace-nowrap px-3 py-1 text-left text-ink-300 hover:bg-ink-800 hover:text-gold-400'

/**
 * MDT's pull menu (`Modules/SidebarModel.lua:376-403`), for the entries the row's footer does not
 * already carry: Move up, Move down and Delete are buttons there, and Reset Preset is the import
 * section's Clear.
 *
 * A disclosure rather than an ARIA menu: the button says whether the list is open, and the entries
 * are ordinary buttons reached with Tab. `role="menu"` would promise navigation by arrow keys.
 *
 * The open state belongs to the route panel, so that opening one row's menu closes another's.
 */
export default function PullMenu({ index, count, open, onOpenChange, onAction }: Props) {
  const { t } = useI18n()
  const wrapper = useRef<HTMLSpanElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const firstEntry = useRef<HTMLButtonElement>(null)

  // On opening only: a peer's edit re-renders the panel, and must not pull focus back to the top.
  useEffect(() => {
    if (open) firstEntry.current?.focus()
  }, [open])

  // A press anywhere else closes it. A press on its own button does not: that button's click
  // toggles it closed by itself.
  useEffect(() => {
    if (!open) return
    const onPress = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPress)
    return () => document.removeEventListener('pointerdown', onPress)
  }, [open, onOpenChange])

  // MDT leaves out a merge with no neighbour to merge into (`SidebarModel.lua:390-397`).
  const entries: { action: PullMenuAction; label: string }[] = [
    { action: 'insertBefore', label: t('route.insertBefore') },
    { action: 'insertAfter', label: t('route.insertAfter') },
    ...(index > 0 ? [{ action: 'mergeUp' as const, label: t('route.mergeUp') }] : []),
    ...(index < count - 1 ? [{ action: 'mergeDown' as const, label: t('route.mergeDown') }] : []),
  ]

  const choose = (action: PullMenuAction) => {
    onOpenChange(false)
    onAction(action)
  }

  return (
    <span
      ref={wrapper}
      className="relative"
      // The row selects its pull on a click; nothing in here is a click on the row.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        // Kept from the page, whose own Escape drops the map's tool and selection.
        e.stopPropagation()
        onOpenChange(false)
        toggle.current?.focus()
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-label={t('route.pullActions')}
        aria-expanded={open}
        title={t('route.pullActions')}
        className="rounded px-1 text-ink-600 hover:text-gold-400"
        onClick={() => onOpenChange(!open)}
      >
        ⋯
      </button>
      {open && (
        <div
          data-testid="pull-menu"
          className="absolute right-0 top-full z-20 mt-1 rounded border border-ink-700 bg-ink-900 py-1 text-xs shadow-lg"
        >
          {entries.map(({ action, label }, k) => (
            <button
              key={action}
              ref={k === 0 ? firstEntry : undefined}
              type="button"
              className={ENTRY_CLASS}
              onClick={() => choose(action)}
            >
              {label}
            </button>
          ))}
          <hr className="my-1 border-ink-700" />
          <button type="button" className={ENTRY_CLASS} onClick={() => choose('clear')}>
            {t('route.clearPull')}
          </button>
        </div>
      )}
    </span>
  )
}
```

- [ ] **Step 5: Run the tests, verbose, and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/PullMenu.test.tsx --reporter=verbose`
Expected: PASS, nothing printed but the test names.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error. A missing or extra key in `fr.ts` fails here.

- [ ] **Step 6: Commit**

```bash
git add src/components/route/PullMenu.tsx src/components/route/PullMenu.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -m "Add a pull menu with MDT's insert, merge and clear entries

The menu says which entry was chosen and nothing more, so the route
panel keeps every decision about the document. It is a disclosure, not
an ARIA menu, because an ARIA menu promises arrow-key navigation. The
French labels are MDT's own.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The menu on every pull's row

**Files:**
- Modify: `src/components/route/RoutePanel.tsx` (imports; state near line 158; the `<li>` near
  line 350; the footer near line 424)
- Test: `src/components/route/RoutePanel.test.tsx` (the `recorder`, line 35; new describe
  `Pull menu`, after `Pull actions`)

**Interfaces:**
- Consumes: `PullMenu`, `PullMenuAction` (Task 7); `addPull(at?)`, `mergePull`, `clearPull`
  (Tasks 3, 4, 6).
- Produces: each row carries `data-pull-row={i}` (the end-to-end test reads it) and opens its menu
  on a right-click.

- [ ] **Step 1: Record the new actions**

In `src/components/route/RoutePanel.test.tsx`, `recorder()`, add to `actions` after
`movePull: log('movePull'),`:

```ts
    mergePull: log('mergePull'),
    clearPull: log('clearPull'),
```

and add `createEvent` to the import from `@testing-library/react`:

```ts
import { cleanup, createEvent, fireEvent, screen, within } from '@testing-library/react'
```

- [ ] **Step 2: Write the failing tests**

After `describe('Pull actions', …)`, add:

```tsx
describe('Pull menu', () => {
  const rowOf = (container: HTMLElement, i: number) => container.querySelectorAll('ol > li')[i] as HTMLElement
  const openMenu = (container: HTMLElement, i: number) =>
    fireEvent.click(within(rowOf(container, i)).getByRole('button', { name: 'Pull actions' }))

  it('gives every pull a menu', () => {
    mount({ route: routeWith(3) })
    expect(screen.getAllByRole('button', { name: 'Pull actions' })).toHaveLength(3)
  })

  it('names each row by its pull, for the end-to-end suite to find', () => {
    const { container } = mount({ route: routeWith(3) })
    expect([...container.querySelectorAll('[data-pull-row]')].map((r) => r.getAttribute('data-pull-row'))).toEqual([
      '0',
      '1',
      '2',
    ])
  })

  it('opens on a right-click anywhere on the row, in place of the browser’s own menu', () => {
    const { container } = mount({ route: routeWith(3) })
    const row = rowOf(container, 1)
    const event = createEvent.contextMenu(row)
    fireEvent(row, event)
    expect(event.defaultPrevented).toBe(true)
    expect(within(row).getByTestId('pull-menu')).toBeDefined()
  })

  it('keeps one menu open at a time', () => {
    const { container } = mount({ route: routeWith(3) })
    openMenu(container, 0)
    openMenu(container, 2)
    expect(screen.getAllByTestId('pull-menu')).toHaveLength(1)
    expect(within(rowOf(container, 2)).getByTestId('pull-menu')).toBeDefined()
  })

  it('does not select the pull when its menu opens', () => {
    const picked: number[] = []
    const { container } = mount({ route: routeWith(3), onCurrentPullChange: (i: number) => picked.push(i) })
    openMenu(container, 2)
    expect(picked).toEqual([])
  })

  // The pull current afterwards is the one MDT selects (`Modules/Pulls.lua:330`, `339`, `402`):
  // the inserted pull, the merged pull — which sits where the upper of the two was — or the
  // cleared pull. Only that one: a row click on top would report the row's own index as well.
  it.each([
    ['Insert before', 'addPull(1)', 1],
    ['Insert after', 'addPull(2)', 2],
    ['Merge up', 'mergePull(1, 0)', 0],
    ['Merge down', 'mergePull(1, 2)', 1],
    ['Clear pull', 'clearPull(1)', 1],
  ])('%s on the second pull reaches the document and makes the right pull current', (entry, call, current) => {
    const picked: number[] = []
    const { container, calls } = mount({ route: routeWith(3), onCurrentPullChange: (i: number) => picked.push(i) })
    openMenu(container, 1)
    fireEvent.click(within(rowOf(container, 1)).getByRole('button', { name: entry }))
    expect(calls).toEqual([call])
    expect(picked).toEqual([current])
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx -t "Pull menu"`
Expected: FAIL, no button named `Pull actions`.

- [ ] **Step 4: Mount the menu in each row**

In `src/components/route/RoutePanel.tsx`:

Add the import after `import NameField from './NameField'`:

```ts
import PullMenu, { type PullMenuAction } from './PullMenu'
```

After the `dropOver` state, add:

```ts
  /** The pull whose menu is open, if any: one at a time. */
  const [menuFor, setMenuFor] = useState<number | null>(null)
```

After `endDrag`, add:

```ts
  /**
   * What an entry of a pull's menu does to the document, and the pull current afterwards: the one
   * MDT selects (`Modules/Pulls.lua:330`, `339`, `402`). A merged pull sits where the upper of the
   * two was.
   */
  const runPullAction = (i: number, action: PullMenuAction) => {
    switch (action) {
      case 'insertBefore':
        actions.addPull(i)
        onCurrentPullChange(i)
        break
      case 'insertAfter':
        actions.addPull(i + 1)
        onCurrentPullChange(i + 1)
        break
      case 'mergeUp':
        actions.mergePull(i, i - 1)
        onCurrentPullChange(i - 1)
        break
      case 'mergeDown':
        actions.mergePull(i, i + 1)
        onCurrentPullChange(i)
        break
      case 'clear':
        actions.clearPull(i)
        onCurrentPullChange(i)
        break
    }
  }
```

On the `<li>`, after `key={i}`, add `data-pull-row={i}`, and after `onDragEnd={endDrag}` add:

```tsx
                onContextMenu={(e) => {
                  // As in MDT, a right-click on the row opens its menu, in place of the browser's.
                  e.preventDefault()
                  setMenuFor(i)
                }}
```

In the row's footer, after the Delete button (the one showing `t('common.delete')`), add:

```tsx
                  <PullMenu
                    index={i}
                    count={route.pulls.length}
                    open={menuFor === i}
                    onOpenChange={(open) => setMenuFor(open ? i : null)}
                    onAction={(action) => runPullAction(i, action)}
                  />
```

- [ ] **Step 5: Run the panel's tests, verbose, and the typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx --reporter=verbose`
Expected: PASS, every test, `adds a pull` still recording `addPull()`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 6: Commit**

```bash
git add src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx
git commit -m "Open a pull's menu from its row, by button or right-click

The button works the same under a finger and a mouse, and the
right-click is where an MDT user looks for it. After each entry, the
current pull is the one MDT selects, so the next pack clicked on the map
lands where it would in game.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: End to end, and what the docs say

**Files:**
- Create: `e2e/pulls.spec.ts`
- Modify: `README.md` (the `## Routes` list, line 204)
- Modify: `.claude/skills/testing/SKILL.md` (the Integration row, line 37; the End-to-end row,
  line 39; the list of specs, line 165)
- Read first: `.claude/skills/testing/SKILL.md`, "The end-to-end suite", and `e2e/markers.spec.ts`.

**Interfaces:**
- Consumes: `data-pull-row` (Task 8); the button name `Pull actions` and the entry names (Task 7);
  `openSession`, `acceptInvitation`, `newParticipant` from `e2e/fixtures.ts`.

- [ ] **Step 1: Write the scenario**

Create `e2e/pulls.spec.ts`:

```ts
// ABOUTME: A pull's menu between real browsers: a merge, an insert and a clear reach a peer.
// ABOUTME: Proves the result leaves in the MDT string, which a third browser reads back.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'

/** The real export, an Altar of Fangs route of 15 pulls (`codec.test.ts` pins both facts). */
const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export.txt', 'utf8').trim()
const SLUG = 'altar-of-fangs'
const PULLS = 15
const EMPTY = 'empty — click a pack on the map'

const rows = (page: Page) => page.locator('[data-pull-row]')
/** Every row as a reader sees it: its mobs, its forces, its health. */
const rowTexts = (page: Page) => rows(page).allInnerTexts()
/** The forces a row adds, read from its `+N · P%`. */
async function forcesOf(page: Page, row: number) {
  const text = await rows(page).nth(row).innerText()
  return Number(text.match(/\+(\d+) ·/)![1])
}

async function importString(page: Page, mdt: string) {
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

test('a merge, an insert and a clear reach a peer, and leave in the MDT string', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Planner')
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()

  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, SLUG, room, 'Watcher')

  await importString(page, EXPORT)
  await expect(rows(page)).toHaveCount(PULLS)
  await expect(rows(watcher)).toHaveCount(PULLS)

  // Merge down, from the row's button: pull 1 into pull 2, whose forces it now carries too.
  const united = (await forcesOf(page, 0)) + (await forcesOf(page, 1))
  await rows(page).nth(0).getByRole('button', { name: 'Pull actions' }).click()
  await page.getByRole('button', { name: 'Merge down', exact: true }).click()
  await expect(rows(page)).toHaveCount(PULLS - 1)
  expect(await forcesOf(page, 0)).toBe(united)
  await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

  // Insert after, from a right-click on the row, as in MDT.
  await rows(page).nth(1).click({ button: 'right' })
  await page.getByRole('button', { name: 'Insert after', exact: true }).click()
  await expect(rows(page)).toHaveCount(PULLS)
  await expect(rows(page).nth(2)).toContainText(EMPTY)
  await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

  // Clear the merged pull.
  await rows(page).nth(0).getByRole('button', { name: 'Pull actions' }).click()
  await page.getByRole('button', { name: 'Clear pull', exact: true }).click()
  await expect(rows(page).nth(0)).toContainText(EMPTY)
  await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

  // The copied string carries all three into a third browser, with no session at all.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await reader.goto(`./#/d/${SLUG}/route`)
  await importString(reader, exported)
  await expect(rows(reader)).toHaveCount(PULLS)
  expect(await rowTexts(reader)).toEqual(await rowTexts(page))

  await watcherContext.close()
  await readerContext.close()
})
```

- [ ] **Step 2: Watch it fail on a broken feature, then pass on the real one**

The feature already exists by this task, so break it on purpose, in the working tree only:

1. In `src/components/route/RoutePanel.tsx`, comment out the `<PullMenu … />` element. Run:
   `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/pulls.spec.ts`
   Expected: FAIL, waiting for the button named `Pull actions`.
2. Put the element back. In `src/lib/mdt/useRouteDoc.ts`, `addPull`, temporarily replace `index`
   in `pulls.insert(index, …)` with `pulls.length`. Run the same command.
   Expected: FAIL on `toContainText(EMPTY)` for row 3: the pull went to the end.
3. Undo that change. Check `git diff src/lib/mdt/useRouteDoc.ts src/components/route/RoutePanel.tsx`
   shows nothing. Run the same command.
   Expected: PASS.

The build runs inside the command (`playwright.config.ts`), so each run takes a few minutes: run
it in the background and wait for it to finish.

- [ ] **Step 3: Say what the route tab offers**

In `README.md`, `## Routes`, replace:

```md
- reorder and color the pulls, following the cumulative forces;
```

with:

```md
- reorder and color the pulls, following the cumulative forces;
- open a pull's menu, from its `⋯` button or a right-click on its row, to insert an empty pull
  before or after it, merge it into the pull above or below, or clear it, as MDT's pull menu does.
  A merged pull keeps the colour of the pull it merged into;
```

- [ ] **Step 4: Say what the suites cover**

In `.claude/skills/testing/SKILL.md`:

- In the Integration row (line 37), after `` `RoutePanel`, `` add `` `PullMenu`, ``.
- In the End-to-end row (line 39), before `— plus one smoke test that only proves the harness loads
  the build`, add: `; a pull merged from its row's menu, an empty pull inserted from a right-click
  and a pull cleared in one browser reaching a second in the same session, and a third browser
  importing the copied MDT string with the same pulls`.
- In the list of specs (line 165), add `` `e2e/pulls.spec.ts`, `` after `` `e2e/plan.spec.ts`, ``.

- [ ] **Step 5: Run the whole end-to-end suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > e2e-out.txt 2>&1` in the
background, then read `e2e-out.txt`.
Expected: every test passes. The relay's `Uncaught Error: internal error` line may appear: it is
documented in the testing skill and is not this task's to chase. Any other failure is. Delete
`e2e-out.txt` afterwards (`node -e "require('fs').unlinkSync('e2e-out.txt')"`): it must not be
committed.

- [ ] **Step 6: Commit**

```bash
git add e2e/pulls.spec.ts README.md .claude/skills/testing/SKILL.md
git commit -m "Prove a pull's menu end to end, and say what it offers

Only real browsers show a right-click opening the row's menu, the
result reaching a peer through the relay, and the copied string coming
back with the same pulls. The scenario was watched failing with the
menu removed and with insertion ignoring its position.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Verify, and open the pull request

**Files:** none changed, unless a check fails.

- [ ] **Step 1: Every check, from clean**

Run each, in this order, and read the output:

```bash
export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck
export PATH="/c/Program Files/nodejs:$PATH"; npm test -- --reporter=verbose > unit-out.txt 2>&1
export PATH="/c/Program Files/nodejs:$PATH"; npm run build
```

Expected: no type error; every test passes and `unit-out.txt` holds nothing but test names and the
summary; the build succeeds. One line is known and not ours: the `relay` project sometimes prints
`TypeError: Can't call WebSocket send() after close()` with every test passing. It is **not** the
`Uncaught Error: internal error` line the testing skill documents for the Playwright suite, and it
is documented nowhere: if it shows, report it by its own text rather than citing the skill. Any
other line printed is ours to explain. Delete `unit-out.txt` afterwards.

- [ ] **Step 2: Look at it in a browser**

Start the dev server (`npm run dev -- --port 5199 --strictPort`, in the background), open
`http://localhost:5199/#/d/altar-of-fangs/route` in the built-in browser, import
`src/lib/mdt/__fixtures__/real-export.txt`, and check: the `⋯` menu opens under its button and
over the sections below; a right-click opens it; Escape closes it; at a phone width (375 × 812)
it fits in the panel. Then stop the server by its port.

- [ ] **Step 3: File the follow-up issue**

Write the body to a scratchpad file, then:
`export PATH="/c/Program Files/GitHub CLI:$PATH"; gh issue create --repo Dudesons/keystone-codex --title "Select several pulls, and merge by dragging a pull's number on the map" --label enhancement --body-file <path>`

The body: MDT's multi-pull menu (`Modules/SidebarModel.lua:379-388`, click, Ctrl and Shift in
`Modules/Sidebar.lua:239-275`) and its drag-to-merge on the map (`Modules/PullLabels.lua:437-479`,
`591-602`); what #89 left out and why (Ctrl and Shift on a phone; the map's numbers take no
pointer events and a drag fights the map's pan); `mergePull(from, into)` already takes any two
pulls.

- [ ] **Step 4: Push and open the pull request**

Push with `-u`, which sets the branch's upstream (not a forbidden flag):
`git push -u origin pull-menu-89`

Write the body to a scratchpad file and open the PR against `main`:
`export PATH="/c/Program Files/GitHub CLI:$PATH"; gh pr create --repo Dudesons/keystone-codex --base main --head pull-menu-89 --title "Merge, insert and clear pulls, as MDT's pull menu does" --body-file <path>`

The body carries, in this order: a summary; the decisions (link the design doc); `Closes #89`;
the follow-up issue's link; the test results; then the in-game check for Damien:

1. On the site, open Altar of Fangs, Route tab, and import `src/lib/mdt/__fixtures__/real-export.txt`
   (15 pulls).
2. Pull 1: `⋯` → *Merge down*. 14 pulls; pull 1 now holds the mobs of the old pulls 1 and 2.
3. Right-click pull 2 → *Insert after*. 15 pulls; pull 3 is empty.
4. Pull 4: `⋯` → *Clear pull*. Pull 4 is empty.
5. *Copy MDT string*, then in game: MDT → Import, paste, import as a new route.
6. Check in MDT: 15 pulls; pull 1 holds the old pulls 1 and 2; pulls 3 and 4 are empty; every other
   pull matches the site; pull 1 is the one selected; no Lua error appears.

End the body with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
