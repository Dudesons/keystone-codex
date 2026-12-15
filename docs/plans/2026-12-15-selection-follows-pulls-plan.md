# The selection follows its pulls — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** in a session, a reader's selection stays on the pulls they chose when a peer adds, moves or deletes pulls, so a pack clicked on the map goes to the pull they meant.

**Architecture:** each pull gets an id in the shared document, which a move keeps and no MDT string carries. A pure function, `followPulls`, carries a list of positions from one state of the route to the next by those ids. A hook, `usePullSelection`, holds the selection with the pulls it was made on and calls that function; `DungeonPage` uses it in place of its own state. The panel, the menu and the map still see positions and do not change.

**Tech Stack:** React 19, TypeScript, Y.js, Vitest 4 with Testing Library, Playwright.

**Spec:** `docs/plans/2026-12-15-selection-follows-pulls-design.md`

## Global Constraints

- English for code, comments, test names and commit messages. No interface string changes.
- Every code file starts with two `ABOUTME: ` comment lines. Comments describe the code as it is, never how it changed.
- TDD: write the test, watch it fail for the expected reason, then write the code.
- The selection is never empty, never names a pull twice, and its last entry is the current pull. It is local: never written to the document, to presence or to an MDT string.
- A pull's id is never written to an MDT string: `pullsToLua` in `src/lib/mdt/route.ts` does not change.
- `RoutePanel.tsx`, `PullMenu.tsx` and `DungeonMap.tsx` do not change.
- No pull action carries an undo origin.
- No mocks: a peer in a test is a real `useRouteDoc` over the in-process channel. Room codes are unique across a test file.
- Test output stays pristine. Check with `npx vitest run --reporter=verbose <file>`: the default reporter hides the console output of passing tests.
- Shell, on this machine: prefix `node`, `npm` and `npx` with `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied. One action per Bash call, and no `cd` in a compound command.
- Git: stage files by name, never with `-u` or `-A`. `--no-verify`, `--no-hooks` and `--no-pre-commit-hook` are forbidden. Commit with `git commit -F <message file>`, the message file outside the repository. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File structure

| File | Responsibility | Task |
| --- | --- | --- |
| `src/lib/mdt/route.ts` (modify) | `Pull.id` | 1 |
| `src/lib/mdt/routeStore.ts` (modify) | Exports `randomId` | 1 |
| `src/lib/mdt/useRouteDoc.ts` (modify) | Writes, keeps and reads the ids | 1 |
| `src/lib/mdt/useRouteDoc.test.tsx`, `codec.test.ts` (modify) | Their tests, between peers too | 1 |
| `src/lib/pullSelection.ts` (modify) | `followPulls` | 2 |
| `src/lib/pullSelection.test.ts` (modify) | Its unit tests | 2 |
| `src/routes/usePullSelection.ts` (create) | Holds the selection and carries it along | 3 |
| `src/routes/DungeonPage.tsx` (modify) | Uses the hook | 3 |
| `src/routes/DungeonPage.test.tsx` (modify) | The page beside a real peer | 3 |
| `e2e/pull-selection.spec.ts` (modify) | The scenario on a phone | 4 |
| `README.md`, `.claude/skills/testing/SKILL.md` (modify) | Docs | 4 |

The code and the tests below were run together once before this plan was written, then taken out of the tree. The results each step expects are the ones seen then.

---

### Task 1: An id for each pull

**Files:**
- Modify: `src/lib/mdt/route.ts:30-33`, `src/lib/mdt/routeStore.ts:49`, `src/lib/mdt/useRouteDoc.ts` (the import at line 27, `makePull`, `readRoute`, `movePull`)
- Test: `src/lib/mdt/useRouteDoc.test.tsx`, `src/lib/mdt/codec.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `Pull.id?: string`, exported from `src/lib/mdt/route.ts`. It is set on every pull read from a document, unique in a route, equal on every peer, and kept by `movePull`. It is absent from a pull read out of an MDT string and from the empty pull shown for a document that holds none.

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/useRouteDoc.test.tsx`, insert before `describe('Import and reset', () => {`:

```tsx
describe('The id of a pull', () => {
  const idsOf = (route: Route) => route.pulls.map((pull) => pull.id)
  /** Three pulls holding packs A to C. */
  const fill = (actions: RouteActions) => {
    actions.addPull()
    actions.addPull()
    ;[packA, packB, packC].forEach((pack, i) => actions.toggleClones(i, pack))
  }

  it('is its own, and the same for every peer', async () => {
    const { host, guest } = await twoPeers('PULLIDSAME', fill)
    const ids = idsOf(host.result.current.route)
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true)
    expect(new Set(ids).size).toBe(3)
    expect(idsOf(guest.result.current.route)).toEqual(ids)
    host.unmount()
    guest.unmount()
  })

  it('stays with the pull through every edit that keeps it', () => {
    const { result } = mount()
    act(() => fill(result.current.actions))
    const [a, b, c] = idsOf(result.current.route)

    act(() => result.current.actions.movePull(0, 2))
    expect(idsOf(result.current.route)).toEqual([b, c, a])

    act(() => {
      const { actions } = result.current
      actions.setPullColor(2, 'abcdef')
      actions.clearPull(0)
      actions.addPull(0)
      actions.mergePull(2, 3)
    })
    const [added, ...kept] = idsOf(result.current.route)
    expect(kept).toEqual([b, a])
    expect([a, b, c]).not.toContain(added)
  })

  it('is another one once a route is imported over the first, or read back from storage', () => {
    const { result, unmount } = mount()
    act(() => fill(result.current.actions))
    const before = idsOf(result.current.route)
    const shared = (route: Route) => idsOf(route).filter((id) => before.includes(id))

    const string = encodeMdtString(routeToLua(result.current.route))
    unmount()
    const { result: reopened } = mount()
    expect(reopened.current.route.pulls).toHaveLength(3)
    expect(shared(reopened.current.route)).toEqual([])

    act(() => void reopened.current.actions.importRoute(string))
    expect(reopened.current.route.pulls).toHaveLength(3)
    expect(shared(reopened.current.route)).toEqual([])
  })

  it('names the copy that holds the mobs, once two peers have moved the pull at the same moment', () => {
    let moved: string | undefined
    editAtOnce(
      'PULLIDMOVE',
      fill,
      (actions, route) => {
        moved = route.pulls[0].id
        actions.movePull(0, 1)
      },
      (actions) => actions.movePull(0, 2),
      (host, guest) => {
        // Both copies survive, as they always have: the second reads as empty.
        expect(host.pulls).toHaveLength(4)
        expect(new Set(idsOf(host)).size).toBe(4)
        const named = host.pulls.filter((pull) => pull.id === moved)
        expect(named.map((pull) => keysOf(pull.clones))).toEqual([keysOf(packA)])
        expect(guest.pulls).toEqual(host.pulls)
      },
    )
  })
})
```

In `src/lib/mdt/codec.test.ts`, insert before `it('preserves the preset fields it does not understand on re-export', () => {`:

```ts
  it('leaves out of the string the ids a document gives its pulls', () => {
    const route = luaToRoute(preset)
    const held = { ...route, pulls: route.pulls.map((pull, i) => ({ ...pull, id: `pull-${i}` })) }
    expect(encodeMdtString(routeToLua(held))).toBe(encodeMdtString(routeToLua(route)))
  })
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx src/lib/mdt/codec.test.ts -t "The id of a pull|leaves out of the string"`

Expected: the four tests of *The id of a pull* FAIL, because every id is `undefined`. The codec test PASSES: it guards the export, which already writes a pull's clones and colour alone.

- [ ] **Step 3: Write the code**

In `src/lib/mdt/route.ts`, `Pull` becomes:

```ts
export interface Pull {
  /**
   * Names the pull while a document holds it, so that a reader's selection can follow it through a
   * peer's edits. Absent from a pull read out of an MDT string, and never written to one.
   */
  id?: string
  color: string
  clones: CloneRef[]
}
```

In `src/lib/mdt/routeStore.ts`, export `randomId`: `function randomId(): string {` becomes `export function randomId(): string {`.

In `src/lib/mdt/useRouteDoc.ts`:

1. Add `randomId` to the import from `./routeStore`, after `newRouteId`.
2. `makePull` becomes:

```ts
/** A pull for the document, under an id of its own unless it stands in for one that had an id. */
function makePull(color: string, clones: string[] = [], id: string = randomId()): PullMap {
  const map = new Y.Map() as PullMap
  map.set('id', id)
  map.set('color', color)
  map.set('clones', Y.Array.from(clones))
  return map
}
```

3. In `readRoute`, the start of the loop over the pulls becomes:

```ts
  // A clone belongs to one pull, and is read in the first that holds it. No write can promise
  // that between peers: two who merge the same pull at once each push its clones into the
  // destination, and two who add one pack to a pull at once each push it there. Every peer
  // converges on the same document, so every peer reads the same route from it. A read skips the
  // later copies; the next pull write deletes them (`dropShadowedClones`).
  const seen = new Set<string>()
  // An id names one pull too, and no write can promise that either: two peers who move one pull at
  // once each insert a copy of it. The first copy, which holds the clones, keeps the id; a later one
  // is read under an id derived from it, the same on every peer.
  const ids = new Set<string>()
  pullsArr?.forEach((pull, i) => {
    let id = pull.get('id') as string | undefined
    while (id !== undefined && ids.has(id)) id += '+'
    if (id !== undefined) ids.add(id)
    const clones = pull.get('clones') as PullShape['clones'] | undefined
```

and the object it pushes gains `id` as its first property:

```ts
    pulls.push({
      id,
      color: (pull.get('color') as string) || nextColor(i),
      clones: keys.map(parseRef),
    })
```

4. In `actions.movePull`, the end of the transaction becomes:

```ts
          const moved = pulls.get(index)
          const clones = (moved.get('clones') as Y.Array<string>).toArray()
          const color = moved.get('color') as string
          const id = moved.get('id') as string | undefined
          // Y.Array has no move operation: remove, then reinsert a copy, under the same id.
          pulls.delete(index, 1)
          pulls.insert(target, [makePull(color, clones, id)])
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx vitest run --reporter=verbose src/lib/mdt/useRouteDoc.test.tsx src/lib/mdt/codec.test.ts`
Expected: PASS, with no console output.

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 5: Commit**

Stage `src/lib/mdt/route.ts`, `src/lib/mdt/routeStore.ts`, `src/lib/mdt/useRouteDoc.ts`, `src/lib/mdt/useRouteDoc.test.tsx` and `src/lib/mdt/codec.test.ts`. Message:

```
Give each pull an id in the shared document

A pull had no identity: moving it deletes it and inserts a copy, so
nothing could tell where a peer had put it. The id goes with the copy.
It stays in the document, since an MDT string has no place for it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 2: Carry a selection from one state of the route to the next

**Files:**
- Modify: `src/lib/pullSelection.ts`
- Test: `src/lib/pullSelection.test.ts`

**Interfaces:**
- Consumes: `Pull` from `src/lib/mdt/route.ts`, with the `id?: string` of Task 1; `currentOf` in the same file.
- Produces: `followPulls(selection: number[], before: Pull[], after: Pull[]): number[]`, exported from `src/lib/pullSelection.ts`. It never returns an empty list, and can return a position past the end of `after` when the two routes share no id: the caller still applies `withinRoute`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/pullSelection.test.ts`, the first line becomes:

```ts
// ABOUTME: Tests the selection of pulls: clicks, the menu opening, a list that changed, merges and deletions.
```

Add `followPulls` to the import, after `currentOf`. Insert before `describe('The pull selected after a merge', () => {`:

```ts
describe('A route edited by a peer', () => {
  /** Pulls named by one letter each; a dot is a pull without an id. */
  const pulls = (names: string) =>
    [...names].map((name) => ({ id: name === '.' ? undefined : name, color: 'ff3eff', clones: [] }))
  const follow = (selection: number[], before: string, after: string) =>
    followPulls(selection, pulls(before), pulls(after))

  it('keeps the selection on its pulls when one is added above, between or below them', () => {
    expect(follow([3, 1], 'ABCD', 'XABCD')).toEqual([4, 2])
    expect(follow([3, 1], 'ABCD', 'ABXCD')).toEqual([4, 1])
    expect(follow([3, 1], 'ABCD', 'ABCDX')).toEqual([3, 1])
  })

  it('follows a selected pull that moves, and stays put as another crosses it', () => {
    expect(follow([0, 2], 'ABCD', 'BCDA')).toEqual([3, 1])
    expect(follow([1], 'ABCD', 'DABC')).toEqual([2])
  })

  it('drops a pull that is gone, current or not', () => {
    expect(follow([0, 3], 'ABCD', 'BCD')).toEqual([2])
    expect(follow([0, 3], 'ABCD', 'ABC')).toEqual([0])
  })

  it('falls back, once every selected pull is gone, on the nearest one left above the current pull', () => {
    // C was current. B went too, so A is the nearest left, though D is nearer in the list.
    expect(follow([1, 2], 'ABCD', 'XAD')).toEqual([1])
  })

  it('falls back on the nearest one below when none is left above', () => {
    expect(follow([0, 1], 'ABCD', 'XCD')).toEqual([1])
  })

  it('keeps the positions when the route on screen is another one, even past its end', () => {
    expect(follow([0, 4], 'ABC', 'VWXYZ')).toEqual([0, 4])
    expect(follow([4], '.', 'VWXYZ')).toEqual([4])
  })

  it('keeps the position of a pull that has no id, and names no pull twice', () => {
    expect(follow([1, 2], 'A.C', 'A.C')).toEqual([1, 2])
    // C moved to the place the pull without an id had.
    expect(follow([1, 2], 'A.C', 'AC.')).toEqual([1])
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/lib/pullSelection.test.ts`
Expected: the seven new tests FAIL with `followPulls is not a function`; the others PASS.

- [ ] **Step 3: Write the code**

In `src/lib/pullSelection.ts`, the header becomes:

```ts
// ABOUTME: Which pulls the route panel has selected: what a click, the menu or an edit of the route does to them.
// ABOUTME: Pure functions over pull indices in click order, as MDT keeps them: the last one is the current pull.

import type { Pull } from './mdt/route'
```

Insert after `withinRoute`:

```ts
/**
 * The selection once the route goes from the pulls `before` to the pulls `after`, so that it stays on
 * the pulls the reader chose while a peer adds, moves or deletes some.
 *
 * Pulls that share no id are another route's, opened or imported over the first: the positions stay as
 * they are. So does the position of a pull without an id. A pull that is gone leaves the selection, and
 * when none is left the nearest one above the current pull takes over, or else the nearest below, as
 * after the reader's own deletion (`pullAfterDelete`).
 */
export function followPulls(selection: number[], before: Pull[], after: Pull[]): number[] {
  const placeOf = new Map<string | undefined, number>()
  after.forEach(({ id }, i) => {
    if (id !== undefined) placeOf.set(id, i)
  })
  if (!before.some(({ id }) => placeOf.has(id))) return selection

  const followed = selection.flatMap((i) => (before[i]?.id === undefined ? i : (placeOf.get(before[i].id) ?? [])))
  // A position kept for want of an id can be the one another pull moved to.
  if (followed.length > 0) return [...new Set(followed)]

  const current = currentOf(selection)
  const nearestFirst = [...before.slice(0, current).reverse(), ...before.slice(current + 1)]
  return nearestFirst.flatMap(({ id }) => placeOf.get(id) ?? []).slice(0, 1)
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx vitest run src/lib/pullSelection.test.ts`
Expected: PASS.

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 5: Commit**

Stage `src/lib/pullSelection.ts` and `src/lib/pullSelection.test.ts`. Message:

```
Work out where a selection goes when a peer edits the route

The selection is a list of positions, which a peer's insertion, move or
deletion shifts. Given the pulls before and after, each entry goes where
its pull went, and one whose pull is gone is dropped.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 3: Hold the selection on its pulls

**Files:**
- Create: `src/routes/usePullSelection.ts`
- Modify: `src/routes/DungeonPage.tsx` (the imports, lines 126-127 and 175-185)
- Test: `src/routes/DungeonPage.test.tsx`, in `describe('Selecting several pulls', …)`

**Interfaces:**
- Consumes: `followPulls(selection, before, after)` and `withinRoute(selection, count)` from `src/lib/pullSelection.ts`; `Pull` from `src/lib/mdt/route.ts`.
- Produces: `usePullSelection(pulls: Pull[]): [number[], (selection: number[]) => void]`. The setter's identity is stable.

- [ ] **Step 1: Write the failing tests**

In `src/routes/DungeonPage.test.tsx`, import the actions' type with the hook:

```tsx
import { useRouteDoc, type RouteActions } from '../lib/mdt/useRouteDoc'
```

In `describe('Selecting several pulls', …)`, insert after `openThreePulls`, before `it('feeds a pack clicked on the map to the pull selected last', …)`:

```tsx
  /**
   * A peer hosting `room`, whose route holds `count` pulls, one pack in each: pull `i` holds pack `i`.
   * A real one, over the in-process channel, as in 'is withdrawn from a peer when Escape drops the tool
   * mid-drag' above.
   */
  function hostPeer(room: string, count: number) {
    const peer = renderHook(() => useRouteDoc(SLUG, lookup.dungeon.mdtIndex))
    act(() => {
      const { actions } = peer.result.current
      for (let i = 1; i < count; i++) actions.addPull()
    })
    act(() => {
      for (let i = 0; i < count; i++) peer.result.current.actions.toggleClones(i, packs[i].members)
    })
    act(() => peer.result.current.joinRoom(room, 'host'))
    const edit = (run: (actions: RouteActions) => void) => act(() => run(peer.result.current.actions))
    /** Where the pull holding pack `i` is now, in the document as the peer reads it. */
    const placeOf = (i: number) => {
      const [{ enemyIdx, cloneIdx }] = packs[i].members
      return peer.result.current.route.pulls.findIndex((pull) =>
        pull.clones.some((ref) => ref.enemyIdx === enemyIdx && ref.cloneIdx === cloneIdx),
      )
    }
    return { peer, edit, placeOf }
  }

  /** The page as a guest of that peer, caught up with its route. */
  async function joinPeer(room: string, count: number) {
    const host = hostPeer(room, count)
    const { container } = await openEn(at(`/d/${SLUG}/route?room=${room}`))
    fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByRole('button', { name: `Join room ${room}` }))
    await waitFor(() => expect(rows(container)).toHaveLength(count))
    return { container, ...host }
  }

  it('feeds the pull selected, once a peer has added one above it', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('FLWADD', 3)
    fireEvent.click(row(container, 1))
    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(rows(container)).toHaveLength(4))
    expect(selected(container)).toEqual([2])

    clickPack(container, 4)
    await waitFor(() => expect(placeOf(4)).toBe(placeOf(1)))
    expect(placeOf(1)).toBe(2)
    peer.unmount()
  })

  it('stays on its pulls when a peer moves one of them, or another across them', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('FLWMOV', 5)
    fireEvent.click(row(container, 3))
    fireEvent.click(row(container, 1), { ctrlKey: true })

    edit((actions) => actions.movePull(0, 4))
    await waitFor(() => expect(selected(container)).toEqual([0, 2]))
    expect(current(container)).toEqual([0])

    edit((actions) => actions.movePull(0, 3))
    await waitFor(() => expect(selected(container)).toEqual([1, 3]))
    expect([placeOf(3), placeOf(1)]).toEqual([1, 3])
    expect(current(container)).toEqual([3])
    peer.unmount()
  })

  it('drops for good a pull a peer deletes, whatever the peer adds next', async () => {
    const { container, peer, edit } = await joinPeer('FLWDEL', 4)
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 3), { ctrlKey: true })

    edit((actions) => actions.removePull(3))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    edit((actions) => actions.addPull())
    await waitFor(() => expect(rows(container)).toHaveLength(4))
    expect(selected(container)).toEqual([1])
    expect(current(container)).toEqual([1])
    peer.unmount()
  })

  it('makes the pull above current when a peer merges away the only one selected', async () => {
    const { container, peer, edit } = await joinPeer('FLWMRG', 4)
    fireEvent.click(row(container, 2))
    edit((actions) => actions.mergePull(2, 3))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(selected(container)).toEqual([1])
    peer.unmount()
  })

  it('follows from where the reader’s own edit left it', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('FLWOWN', 4)
    fireEvent.click(within(row(container, 0)).getByTitle('Move down'))
    expect(selected(container)).toEqual([1])
    await waitFor(() => expect(placeOf(0)).toBe(1))

    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(selected(container)).toEqual([2]))
    expect(placeOf(0)).toBe(2)
    peer.unmount()
  })

  it('finds its pulls again after a pause during which a peer reordered the route', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route?room=FLWPSE`))
    const dialog = await screen.findByRole('dialog')
    const setVisibility = (value: 'visible' | 'hidden') => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    // Fake timers once the page is up and before either session opens, as in 'does not cry outage when
    // the session paused itself' above. The channel between the two delivers at once, so nothing waits.
    vi.useFakeTimers()
    try {
      const { peer, edit, placeOf } = hostPeer('FLWPSE', 4)
      fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
      fireEvent.click(screen.getByRole('button', { name: 'Join room FLWPSE' }))
      expect(rows(container)).toHaveLength(4)
      fireEvent.click(row(container, 2))

      setVisibility('hidden')
      act(() => void vi.advanceTimersByTime(5 * 60_000))
      expect(screen.getByText('paused — nobody was here')).toBeDefined()
      edit((actions) => actions.movePull(2, -2))
      expect(placeOf(2)).toBe(0)
      expect(selected(container)).toEqual([2])

      fireEvent.click(screen.getByRole('button', { name: 'Return to the room' }))
      act(() => peer.result.current.resumeRoom())
      expect(selected(container)).toEqual([0])
      peer.unmount()
    } finally {
      setVisibility('visible')
      vi.useRealTimers()
    }
  })
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/routes/DungeonPage.test.tsx -t "Selecting several pulls"`

Expected: the six new tests FAIL, each on the row selected: the selection stayed at its old position. The other seven PASS.

- [ ] **Step 3: Write the code**

Create `src/routes/usePullSelection.ts`:

```ts
// ABOUTME: Holds the pulls a reader selected, and keeps the selection on them when a peer edits the route.
// ABOUTME: Takes and gives positions in the list; the pulls' ids only carry them from one route state to the next.

import { useCallback, useState } from 'react'
import type { Pull } from '../lib/mdt/route'
import { followPulls, withinRoute } from '../lib/pullSelection'

/**
 * The selection over `pulls`, in click order, and its setter. Local, as the brush is: a peer selects
 * their own.
 *
 * The setter takes positions in the route as it stands once the event calling it is over: an action
 * that edits the route sets the selection it leaves in the same event. The next render ties them to the
 * pulls then on screen, and from then on they follow those pulls.
 */
export function usePullSelection(pulls: Pull[]): [number[], (selection: number[]) => void] {
  /** `pulls` is the list `selection` names positions in, null until the render that ties the two. */
  const [held, setHeld] = useState<{ selection: number[]; pulls: Pull[] | null }>({ selection: [0], pulls })

  let { selection } = held
  if (held.pulls !== pulls) {
    if (held.pulls) selection = followPulls(selection, held.pulls, pulls)
    // Set while rendering, so no commit shows the positions of the route before.
    setHeld({ selection, pulls })
  }

  const select = useCallback((next: number[]) => setHeld({ selection: next, pulls: null }), [])

  // Trimmed at the read and not in the state: a route just opened reaches the screen one render after
  // the selection naming its last pull is set, and the position must survive until then.
  return [withinRoute(selection, pulls.length), select]
}
```

In `src/routes/DungeonPage.tsx`:

1. Import `currentOf` alone from `../lib/pullSelection`, and add after the type import from `../lib/types`:

```ts
import { usePullSelection } from './usePullSelection'
```

2. Delete the `lastSelection` state and the comment above it.
3. Replace the `selection` constant and the comment above it, and `keepCurrentPull` with its comment, so that the passage reads:

```tsx
  const [selection, setSelection] = usePullSelection(route.pulls)
  /** The pull a mob clicked on the map goes to. */
  const currentPull = currentOf(selection)

  /** Joining or leaving a session can put another route on screen, where the other pulls selected
      would be whichever ones sit at the same places. The one kept is the one on screen. */
  const keepCurrentPull = useCallback(() => setSelection([currentPull]), [currentPull, setSelection])
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx vitest run --reporter=verbose src/routes/DungeonPage.test.tsx`
Expected: PASS, with no console output. *makes the last pull of a longer route current and alone selected once it is opened* is the one that fails if the hook trims what it stores.

- [ ] **Step 5: Use the helper in the two tests that repeat it**

Two older tests in the same `describe` set up a peer and join it by hand. They keep their assertions and take the helper's setup:

```tsx
  it('never shows a pull a peer has deleted as selected', async () => {
    const { container, peer, edit } = await joinPeer('SELDEL', 3)
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 2), { ctrlKey: true })
    expect(selected(container)).toEqual([1, 2])

    edit((actions) => actions.removePull(2))
    await waitFor(() => expect(rows(container)).toHaveLength(2))
    expect(selected(container)).toEqual([1])
    expect(current(container)).toEqual([1])

    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(1))
    expect(current(container)).toEqual([0])
    peer.unmount()
  })
```

```tsx
  it('closes the menu of several when a peer moves a pull, though the number of rows stays', async () => {
    const { container, peer, edit } = await joinPeer('MENUMV', 3)
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 2), { ctrlKey: true })
    fireEvent.click(within(row(container, 1)).getByRole('button', { name: 'Pull actions' }))
    expect(within(screen.getByTestId('pull-menu')).getByRole('button', { name: 'Merge' })).toBeDefined()

    edit((actions) => actions.movePull(0, 2))
    await waitFor(() => expect(screen.queryByTestId('pull-menu')).toBeNull())
    expect(rows(container)).toHaveLength(3)
    peer.unmount()
  })
```

- [ ] **Step 6: Run the whole suite**

Run: `npm test`
Expected: PASS, 18 tests more than on `main` (2324).

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 7: Commit**

Stage `src/routes/usePullSelection.ts`, `src/routes/DungeonPage.tsx` and `src/routes/DungeonPage.test.tsx`. Message:

```
Keep the selection on its pulls when a peer edits the route

A peer inserting a pull above the reader's sent the reader's next pack to
another pull. The page now holds the selection with the pulls it was made
on, and carries it along whenever the route changes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 4: Prove it in real browsers, and say it

**Files:**
- Modify: `e2e/pull-selection.spec.ts`, `README.md:216-217`, `.claude/skills/testing/SKILL.md` (the End-to-end row of the coverage table, and *Not covered directly*)

**Interfaces:**
- Consumes: the behaviour of Task 3.
- Produces: nothing other tasks use.

- [ ] **Step 1: Write the scenario**

In `e2e/pull-selection.spec.ts`, the second line becomes:

```ts
// ABOUTME: list and whose MDT string follow, and by touch on a phone, where it stays put as a peer edits the route.
```

Insert before `test.describe('with a mouse', () => {`:

```ts
/** The code of the session open on this page, read from the link it offers. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}
```

In the first scenario, the four lines that copy the link and read the room from it become `const room = await roomOf(page)`.

Add at the end of `test.describe('on a phone', …)`:

```ts
  test('taps on the map keep feeding the pull selected once a peer has added one above it', async ({ page, browser }) => {
    const plannerContext = await newParticipant(browser, DESKTOP)
    const planner = await plannerContext.newPage()
    await openSession(planner, SLUG, 'Planner')
    await acceptInvitation(page, SLUG, await roomOf(planner), 'Reader')
    await importString(planner, EXPORT)
    await planner.getByRole('button', { name: '+ Pull' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 1)
    await expect(rows(page).nth(PULLS)).toContainText(EMPTY)
    await line(page, PULLS).tap()

    await line(planner, 0).click({ button: 'right' })
    await menu(planner).getByRole('button', { name: 'Insert before' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 2)
    expect(await selection(page)).toEqual({ selected: [PULLS + 1], current: PULLS + 1 })

    const show = page.getByRole('group', { name: 'Show' })
    await show.getByRole('button', { name: 'Map' }).tap()
    // The last blip drawn: none lies over it to take the touch.
    await page.locator('[data-clone]').last().tap()
    await show.getByRole('button', { name: 'Route' }).tap()
    await expect(rows(page).nth(PULLS + 1)).not.toContainText(EMPTY)
    await expect(rows(planner).nth(PULLS + 1)).not.toContainText(EMPTY)
    await expect(rows(planner).first(), 'the pull the planner added').toContainText(EMPTY)

    await plannerContext.close()
  })
```

- [ ] **Step 2: Watch it fail without the feature, then pass**

The scenario is written after the code, so prove that it can fail. In `src/routes/usePullSelection.ts`, replace `if (held.pulls) selection = followPulls(selection, held.pulls, pulls)` with `void followPulls`.

Run: `npx playwright test e2e/pull-selection.spec.ts -g "taps on the map"`
Expected: FAIL on the selection: `current` is 15 where 16 is expected.

Restore the line; `git diff --stat src/` must then print nothing. Ports 8787 and 4173 must be free: if Playwright says one is in use, another lane is running its own suite. Wait and run again, and stop no process you did not start.

Run: `npx playwright test e2e/pull-selection.spec.ts`
Expected: 3 passed.

- [ ] **Step 3: Update the documents**

`README.md`, in the bullet on selecting several pulls, `In a session, each person has a selection of their own;` becomes, wrapped as its neighbours are:

```
In a session, each person has a selection of their own, which stays on its pulls when
somebody else adds, moves or deletes some;
```

`.claude/skills/testing/SKILL.md`:

- In the End-to-end row, after `cleared then deleted from a menu that stays inside the screen;`, add: ` a tap on a phone's map feeding the pull selected there, once a pull added above it in another browser has pushed it down;`
- In *Not covered directly*, add `routes/usePullSelection.ts` to the first list, and end the paragraph's sentence on `keyLevel.tsx` with: `; usePullSelection.ts is exercised through DungeonPage, beside a real peer` (both names in backticks, as their neighbours are).

- [ ] **Step 4: Run everything**

Run: `npm run typecheck`, `npm test`, `npm run build`, then `npm run test:e2e`.
Expected: exit 0 for each; 83 scenarios passed, one more than on `main`.

- [ ] **Step 5: Commit**

Stage `e2e/pull-selection.spec.ts`, `README.md` and `.claude/skills/testing/SKILL.md`. Message:

```
Prove in two browsers that a selection follows its pulls

A phone taps the map while another browser has just added a pull above
the one selected there: the pack must reach the pull the reader chose.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

## After the tasks

A whole-branch review, then a pull request to `main` from `claude/selection-follows-pulls`. It closes no issue. Damien merges it.
