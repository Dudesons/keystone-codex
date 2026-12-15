# Select several pulls — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a reader selects several pulls in the route panel, by mouse or by touch, and merges, clears or deletes them at once from the pull menu, as in MDT.

**Architecture:** `DungeonPage` holds the selected pulls in click order, the current one last, in place of one current pull. What a click, a menu or a peer's edit does to that list is pure and lives in `src/lib/pullSelection.ts`. The route document gains three actions that take a list of pulls and write one transaction each; `RoutePanel` and `PullMenu` call them.

**Tech Stack:** React 19, TypeScript, Tailwind 4, Y.js, Vitest 4 with Testing Library, Playwright.

**Spec:** `docs/plans/2026-12-14-pull-selection-design.md`

## Global Constraints

- English for code, comments, test names and commit messages. Interface strings go in both `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`.
- Every code file starts with two `ABOUTME: ` comment lines. Comments describe the code as it is, never how it changed.
- TDD: write the test, watch it fail for the expected reason, then write the code.
- The selection is never empty. Its last entry is the current pull. It is local: never written to the document, to presence or to an MDT string.
- The export still writes `currentPull = 1` and `selection = {1}`: `src/lib/mdt/route.ts` does not change.
- `removePull` keeps its behaviour: deleting a route's only pull leaves an empty pull.
- No pull action carries an undo origin.
- French labels, exact: `Sélectionner plusieurs`, `Fusionner`, `Effacer les pulls`, `Supprimer`. English labels, exact: `Select several`, `Merge`, `Clear pulls`, `Delete`.
- Do not touch `withAdopted`, `importRoute` or `readRoute` in `src/lib/mdt/useRouteDoc.ts`, nor `src/lib/mdt/objects.ts`: two other branches are changing them.
- Test output stays pristine. Check with `npx vitest run --reporter=verbose <file>`: the default reporter hides the console output of passing tests.
- Shell, on this machine: prefix `node`, `npm` and `npx` with `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied. One action per Bash call, and no `cd` in a compound command.
- Git: stage files by name, never with `-u` or `-A`. `--no-verify`, `--no-hooks` and `--no-pre-commit-hook` are forbidden. Commit with `git commit -F <message file>`, the message file outside the repository. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File structure

| File | Responsibility | Task |
| --- | --- | --- |
| `src/lib/pullSelection.ts` (create) | What clicks, the menu and peers' edits do to the selection | 1 |
| `src/lib/pullSelection.test.ts` (create) | Its unit tests | 1 |
| `src/lib/mdt/useRouteDoc.ts` (modify) | `mergePulls`, `clearPulls`, `removePulls` | 2 |
| `src/lib/mdt/useRouteDoc.test.tsx` (modify) | Their tests, between peers too | 2 |
| `src/routes/DungeonPage.tsx` (modify) | Holds the selection | 3 |
| `src/components/route/RoutePanel.tsx` (modify) | Row clicks, row styles, *Select several* (3); the menu's actions (4) | 3, 4 |
| `src/components/route/PullMenu.tsx` (modify) | The entries for several pulls | 4 |
| `src/lib/i18n/en.ts`, `fr.ts` (modify) | Strings | 3, 4 |
| `e2e/pulls.ts` (create) | Reading pull rows, shared by the two pull scenarios | 5 |
| `e2e/pull-selection.spec.ts` (create) | The mouse and touch scenarios | 5 |
| `e2e/pulls.spec.ts`, `README.md`, `.claude/skills/testing/SKILL.md` (modify) | Shared helpers, docs | 5 |

---

### Task 1: The selection's logic

**Files:**
- Create: `src/lib/pullSelection.ts`
- Test: `src/lib/pullSelection.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces, all exported from `src/lib/pullSelection.ts`:
  - `interface ClickKeys { toggle: boolean; range: boolean }`
  - `currentOf(selection: number[]): number`
  - `clickPull(selection: number[], index: number, keys: ClickKeys): number[]`
  - `openMenuOn(selection: number[], index: number): number[]`, which returns the very array it was given when nothing changes
  - `withinRoute(selection: number[], count: number): number[]`, which returns the very array it was given when nothing changes
  - `pullAfterMerge(selection: number[], into: number): number`
  - `pullAfterDelete(selection: number[], anchor: number, count: number): number`

- [ ] **Step 1: Write the failing test**

Create `src/lib/pullSelection.test.ts`:

```ts
// ABOUTME: Tests the selection of pulls: clicks, the menu opening, a list that shrank, merges and deletions.
// ABOUTME: Indices count from 0, where MDT's count from 1.

import { describe, expect, it } from 'vitest'
import { clickPull, currentOf, openMenuOn, pullAfterDelete, pullAfterMerge, withinRoute } from './pullSelection'

const PLAIN = { toggle: false, range: false }
const TOGGLE = { toggle: true, range: false }
const RANGE = { toggle: false, range: true }

describe('The current pull', () => {
  it('is the last one selected, not the lowest nor the highest', () => {
    expect(currentOf([4, 0, 2])).toBe(2)
  })
})

describe('A click on a pull', () => {
  it('selects it alone when no key is held', () => {
    expect(clickPull([0, 3], 1, PLAIN)).toEqual([1])
  })

  it('with toggle, adds it last, whatever its place in the list', () => {
    expect(clickPull([2, 3], 0, TOGGLE)).toEqual([2, 3, 0])
  })

  it('with toggle, takes it off when it was selected, and the last one left is current', () => {
    expect(clickPull([2, 3, 0], 0, TOGGLE)).toEqual([2, 3])
  })

  it('with toggle, keeps the only pull selected: a selection is never empty', () => {
    expect(clickPull([2], 2, TOGGLE)).toEqual([2])
  })

  it('with range, walks down from the current pull to the clicked one', () => {
    expect(clickPull([1], 4, RANGE)).toEqual([1, 2, 3, 4])
  })

  it('with range, walks up and steps over pulls already selected', () => {
    // MDT's own example, counted from 1: {1, 5} then 3 gives {1, 5, 4, 3}.
    expect(clickPull([0, 4], 2, RANGE)).toEqual([0, 4, 3, 2])
  })

  it('with range, leaves a clicked pull that was already selected where it was', () => {
    expect(clickPull([0, 3], 0, RANGE)).toEqual([0, 3, 2, 1])
  })

  it('with range, changes nothing on the current pull itself', () => {
    expect(clickPull([0, 3], 3, RANGE)).toEqual([0, 3])
  })

  it('toggles when both keys are held', () => {
    expect(clickPull([0], 3, { toggle: true, range: true })).toEqual([0, 3])
  })

  it('leaves the selection it was given untouched', () => {
    const before = [0, 4]
    clickPull(before, 2, RANGE)
    clickPull(before, 2, TOGGLE)
    expect(before).toEqual([0, 4])
  })
})

describe('Opening the menu', () => {
  it('keeps a selection its pull belongs to', () => {
    const selection = [3, 1]
    expect(openMenuOn(selection, 3)).toBe(selection)
  })

  it('selects its pull alone when another single pull was selected', () => {
    expect(openMenuOn([3], 1)).toEqual([1])
  })

  it('adds its pull to several already selected', () => {
    expect(openMenuOn([3, 1], 0)).toEqual([3, 1, 0])
  })
})

describe('A route that lost pulls', () => {
  it('keeps a selection that still fits', () => {
    const selection = [2, 0]
    expect(withinRoute(selection, 3)).toBe(selection)
  })

  it('drops the pulls past its end', () => {
    expect(withinRoute([0, 4, 1, 3], 3)).toEqual([0, 1])
  })

  it('falls back on its last pull when none is left', () => {
    expect(withinRoute([4, 5], 3)).toEqual([2])
  })
})

describe('The pull selected after a merge', () => {
  it('moves up by the selected pulls above the destination, and by those alone', () => {
    expect(pullAfterMerge([0, 3, 1, 5], 3)).toBe(1)
  })

  it('stays put when every other selected pull is below', () => {
    expect(pullAfterMerge([2, 0, 4], 0)).toBe(0)
  })
})

describe('The pull selected after a deletion', () => {
  it('is the nearest pull left above the one whose menu was used', () => {
    // Of 0..5, pulls 1, 4 and 2 go. Above 4, pull 3 is left, and two pulls above it are gone.
    expect(pullAfterDelete([1, 4, 2], 4, 6)).toBe(1)
  })

  it('is the nearest one below when none is left above', () => {
    expect(pullAfterDelete([1, 0], 1, 4)).toBe(0)
  })

  it('is the one pull left when every pull was selected', () => {
    expect(pullAfterDelete([2, 0, 1], 1, 3)).toBe(0)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/pullSelection.test.ts`
Expected: FAIL, the module `./pullSelection` cannot be resolved.

- [ ] **Step 3: Write the implementation**

Create `src/lib/pullSelection.ts`:

```ts
// ABOUTME: Which pulls the route panel has selected: what a click, the menu or a shorter route does to them.
// ABOUTME: Pure functions over pull indices in click order, as MDT keeps them: the last one is the current pull.

/** What a click on a pull asks for, beyond selecting it alone. */
export interface ClickKeys {
  /** Add the pull to the selection, or take it off. Ctrl, or Cmd on a Mac. */
  toggle: boolean
  /** Add every pull from the current one to this one. Shift. */
  range: boolean
}

/** The pull a click on the map feeds: the last one selected, as in MDT (`Modules/Pulls.lua:78-81`). */
export const currentOf = (selection: number[]): number => selection[selection.length - 1]

/**
 * The selection after a click on pull `index`, as MDT's `Selection.Click` works it out
 * (`MythicDungeonTools_UI/Kit/Pure/Selection.lua:37-63`).
 *
 * Toggling the only selected pull keeps it, so a selection always names a current pull. MDT empties
 * it and then fills it again with the same pull (`Modules/Pulls.lua:406-407`).
 */
export function clickPull(selection: number[], index: number, { toggle, range }: ClickKeys): number[] {
  if (toggle) {
    if (!selection.includes(index)) return [...selection, index]
    const left = selection.filter((i) => i !== index)
    return left.length > 0 ? left : selection
  }
  if (range) {
    const anchor = currentOf(selection)
    const step = index < anchor ? -1 : 1
    const next = [...selection]
    for (let i = anchor; i !== index + step; i += step) {
      if (!next.includes(i)) next.push(i)
    }
    return next
  }
  return [index]
}

/**
 * The selection once the menu opens on pull `index`. A menu acts on the pull it opens on, so that
 * pull joins a selection of several, and replaces a selection of one (`Selection.lua:38-44`).
 */
export function openMenuOn(selection: number[], index: number): number[] {
  if (selection.includes(index)) return selection
  return selection.length === 1 ? [index] : [...selection, index]
}

/** The selection over a route of `count` pulls: a peer can delete pulls it names. */
export function withinRoute(selection: number[], count: number): number[] {
  if (selection.every((i) => i < count)) return selection
  const left = selection.filter((i) => i < count)
  return left.length > 0 ? left : [count - 1]
}

/** How far a pull moves up the list once the selected pulls above it are gone. */
const selectedAbove = (selection: number[], index: number) => selection.filter((i) => i < index).length

/** Where the pull merged into `into` ends up (`Modules/Pulls.lua:263-269`). */
export const pullAfterMerge = (selection: number[], into: number): number => into - selectedAbove(selection, into)

/**
 * The pull to select once `selection` is deleted from the menu of pull `anchor`: the nearest one left
 * above it, or else below it (`Modules/SidebarModel.lua:331-352`).
 */
export function pullAfterDelete(selection: number[], anchor: number, count: number): number {
  const left = (i: number) => !selection.includes(i)
  let nearest = anchor
  while (nearest >= 0 && !left(nearest)) nearest--
  if (nearest < 0) {
    nearest = anchor
    while (nearest < count && !left(nearest)) nearest++
  }
  // Every pull was selected, so one is kept, and it is the whole route.
  if (nearest === count) return 0
  return nearest - selectedAbove(selection, nearest)
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run --reporter=verbose src/lib/pullSelection.test.ts`
Expected: PASS, 22 tests, nothing else printed.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: exit 0, no error.

- [ ] **Step 6: Commit**

Stage `src/lib/pullSelection.ts` and `src/lib/pullSelection.test.ts`. Message:

```
Work out a selection of several pulls, as MDT does

Clicks, the menu, a merge, a deletion and a peer who deletes pulls each
change which pulls are selected. Those rules are MDT's and need no
component, so they stand alone and are tested alone.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 2: Merging, clearing and removing several pulls in the document

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts` (a helper after `dropShadowedClones`, the `RouteActions` interface around line 386, two callbacks after `withPulls` around line 681, the `actions` object around line 845)
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces, on `RouteActions`:
  - `mergePulls(from: number[], into: number): void`
  - `clearPulls(indices: number[]): void`
  - `removePulls(indices: number[]): void`

- [ ] **Step 1: Write the failing tests**

In `src/lib/mdt/useRouteDoc.test.tsx`, add two imports beside `import * as encoding from 'lib0/encoding'`:

```ts
import * as broadcast from 'lib0/broadcastchannel'
import * as decoding from 'lib0/decoding'
```

Add this helper after `editAtOnce`:

```ts
/**
 * How many document updates the peers of the room joined last send each other while `edit` runs.
 *
 * Heard on the channel the peers themselves meet over, which `y-websocket` names by the URL its
 * socket dials, less the query.
 */
function updatesDuring(edit: () => void): number {
  const channel = SilentSocket.instances.at(-1)!.url.split('?')[0]
  let updates = 0
  const listener = broadcast.subscribe(channel, (data: ArrayBuffer) => {
    const decoder = decoding.createDecoder(new Uint8Array(data))
    if (decoding.readVarUint(decoder) !== messageSync) return
    if (decoding.readVarUint(decoder) === syncProtocol.messageYjsUpdate) updates++
  })
  try {
    edit()
  } finally {
    broadcast.unsubscribe(channel, listener)
  }
  return updates
}
```

Add this `describe` after `describe('Clearing a pull', …)`:

```ts
describe('Acting on several pulls at once', () => {
  const packD = packs[3].members
  const packE = packs[4].members

  /** Five pulls holding packs A to E, coloured by position. */
  const fill = (actions: RouteActions) => {
    for (let i = 0; i < 4; i++) actions.addPull()
    ;[packA, packB, packC, packD, packE].forEach((pack, i) => actions.toggleClones(i, pack))
  }
  const fivePulls = () => {
    const mounted = mount()
    act(() => fill(mounted.result.current.actions))
    return mounted
  }
  const contents = (route: Route) => route.pulls.map((pull) => keysOf(pull.clones))
  const colours = (route: Route) => route.pulls.map((pull) => pull.color)

  it('merges pulls from above and below into one, which keeps its colour and its place among those left', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.mergePulls([4, 0], 2))
    expect(contents(result.current.route)).toEqual([
      keysOf(packB),
      keysOf([...packA, ...packC, ...packE]),
      keysOf(packD),
    ])
    expect(colours(result.current.route)).toEqual([nextColor(1), nextColor(2), nextColor(3)])
  })

  it('ignores, among the pulls to merge, the destination, a repeat and an index outside the list', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.mergePulls([1, 0, 0, 7, -1], 1))
    expect(contents(result.current.route)).toEqual([
      keysOf([...packA, ...packB]),
      keysOf(packC),
      keysOf(packD),
      keysOf(packE),
    ])
  })

  it('merges nothing into a destination outside the list', () => {
    const { result } = fivePulls()
    const before = result.current.route.pulls
    act(() => result.current.actions.mergePulls([0, 1], 5))
    act(() => result.current.actions.mergePulls([0, 1], -1))
    expect(result.current.route.pulls).toEqual(before)
  })

  it('clears several pulls, which keep their colours and their places', () => {
    const { result } = fivePulls()
    const before = colours(result.current.route)
    act(() => result.current.actions.clearPulls([3, 0, 9]))
    expect(contents(result.current.route)).toEqual([[], keysOf(packB), keysOf(packC), [], keysOf(packE)])
    expect(colours(result.current.route)).toEqual(before)
  })

  it('removes several pulls, in whatever order they are given', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.removePulls([1, 4, 1, 0, 9]))
    expect(contents(result.current.route)).toEqual([keysOf(packC), keysOf(packD)])
  })

  it('keeps the list’s last pull, mobs and all, when asked to remove every pull', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.removePulls([4, 0, 1, 2, 3]))
    expect(contents(result.current.route)).toEqual([keysOf(packE)])
  })

  it('reaches a peer as one update, however many pulls it touches', async () => {
    const { host, guest } = await twoPeers('SEVERALONE', fill)
    const run = (edit: (actions: RouteActions) => void) =>
      updatesDuring(() => act(() => edit(host.result.current.actions)))

    // The control: one call per pull sends one update per pull, which the count does see.
    expect(run((actions) => [0, 1].forEach((i) => actions.clearPull(i)))).toBe(2)

    expect(run((actions) => actions.clearPulls([2, 3]))).toBe(1)
    expect(run((actions) => actions.mergePulls([0, 1], 4))).toBe(1)
    expect(run((actions) => actions.removePulls([0, 1]))).toBe(1)

    expect(contents(host.result.current.route)).toEqual([keysOf(packE)])
    await waitFor(() => expect(guest.result.current.route.pulls).toEqual(host.result.current.route.pulls))
    host.unmount()
    guest.unmount()
  })

  it('keeps a pack a peer adds to the destination while several pulls merge into it', () => {
    const packF = packs[5].members
    editAtOnce(
      'SEVERALMERGEADD',
      fill,
      (actions) => actions.mergePulls([0, 3], 1),
      (actions) => actions.toggleClones(1, packF),
      (host, guest) => {
        const expected = [keysOf([...packA, ...packB, ...packD, ...packF]), keysOf(packC), keysOf(packE)]
        expect(contents(host)).toEqual(expected)
        expect(contents(guest)).toEqual(expected)
      },
    )
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx -t "Acting on several pulls at once"`
Expected: FAIL, 8 tests, each on `mergePulls`, `clearPulls` or `removePulls` `is not a function`. In the test that counts updates, the control line above them passes.

- [ ] **Step 3: Declare the actions**

In `src/lib/mdt/useRouteDoc.ts`, in `interface RouteActions`, replace

```ts
  mergePull(from: number, into: number): void
```

with

```ts
  mergePull(from: number, into: number): void
  /**
   * Merges every pull of `from` into pull `into`, as `mergePull` does one, in a single edit: a peer
   * never sees part of the merge. An index outside the list, a repeat and `into` itself are ignored
   * in `from`. Does nothing for an `into` outside the list.
   */
  mergePulls(from: number[], into: number): void
```

and replace

```ts
  clearPull(index: number): void
```

with

```ts
  clearPull(index: number): void
  /** Empties every pull of `indices`, as `clearPull` does one, in a single edit. */
  clearPulls(indices: number[]): void
  /**
   * Deletes every pull of `indices` in a single edit, except that the list's last pull stays, mobs
   * and all, when they name every pull: MDT's rule (`Modules/SidebarModel.lua:331-352`). `removePull`
   * differs there: deleting the route's only pull leaves an empty one.
   */
  removePulls(indices: number[]): void
```

- [ ] **Step 4: Implement them**

After `dropShadowedClones`, add:

```ts
/**
 * The pulls `indices` names in a list of `count`, once each, in the list's order. Deleting them from
 * the last keeps the others' indices true meanwhile.
 */
const pullsNamed = (indices: number[], count: number): number[] =>
  [...new Set(indices)].filter((i) => i >= 0 && i < count).sort((a, b) => a - b)
```

After the `withPulls` callback, add:

```ts
  const mergePulls = useCallback(
    (from: number[], into: number) =>
      withPulls((pulls) => {
        if (into < 0 || into >= pulls.length) return
        const sources = pullsNamed(from, pulls.length).filter((i) => i !== into)
        if (sources.length === 0) return
        const clonesOf = (i: number) => pulls.get(i).get('clones') as Y.Array<string>
        // Poured into the destination's own array rather than rebuilt as `movePull` rebuilds:
        // a pack a peer adds to the destination meanwhile survives, and the destination's
        // colour stays without anything choosing it. A peer merging the destination the other
        // way at the same moment deletes the pull this pours into, and both pulls' clones are
        // lost: the same family as a peer deleting a pull someone else is editing.
        clonesOf(into).push(sources.flatMap((i) => clonesOf(i).toArray()))
        for (const i of sources.reverse()) pulls.delete(i, 1)
      }),
    [withPulls],
  )

  const clearPulls = useCallback(
    (indices: number[]) =>
      withPulls((pulls) => {
        for (const i of pullsNamed(indices, pulls.length)) {
          // Emptied in place: a pack a peer adds to it meanwhile stays.
          const clones = pulls.get(i).get('clones') as Y.Array<string>
          if (clones.length > 0) clones.delete(0, clones.length)
        }
      }),
    [withPulls],
  )
```

In the `actions` object, after `removePull`, add:

```ts
      removePulls: (indices) =>
        withPulls((pulls) => {
          const gone = pullsNamed(indices, pulls.length)
          if (gone.length === pulls.length) gone.pop()
          for (const i of gone.reverse()) pulls.delete(i, 1)
        }),
```

Replace the whole `mergePull` entry, its comment included (it now stands in `mergePulls`), with:

```ts
      mergePull: (from, into) => mergePulls([from], into),
      mergePulls,
```

Replace the whole `clearPull` entry with:

```ts
      clearPull: (index) => clearPulls([index]),
      clearPulls,
```

Add `mergePulls` and `clearPulls` to the dependency array of the `actions` `useMemo`, beside `withPulls`.

- [ ] **Step 5: Run the file to see it pass**

Run: `npx vitest run --reporter=verbose src/lib/mdt/useRouteDoc.test.tsx`
Expected: PASS, the whole file: the existing `Merging pulls`, `One clone, one pull`, `A pull write acts on the route as it is read` and `Clearing a pull` tests now run through the list versions, unchanged.

- [ ] **Step 6: Typecheck, then commit**

Run: `npm run typecheck`
Expected: exit 0.

Stage `src/lib/mdt/useRouteDoc.ts` and `src/lib/mdt/useRouteDoc.test.tsx`. Message:

```
Merge, clear and remove several pulls in one edit

One call per pull would send a peer one update per pull, and each
deletion would shift the indices the next call uses. The single merge and
clear now run through the list versions. Removing every pull keeps the
last one, as MDT does; the row's own delete still leaves an empty pull.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 3: Selecting several pulls in the panel

**Files:**
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Modify: `src/components/route/RoutePanel.tsx`
- Modify: `src/routes/DungeonPage.tsx`
- Test: `src/components/route/RoutePanel.test.tsx`, `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `clickPull`, `currentOf`, `withinRoute` from `src/lib/pullSelection.ts` (Task 1).
- Produces:
  - `RoutePanel` props `selection: number[]` and `onSelectionChange: (selection: number[]) => void`, in place of `currentPull` and `onCurrentPullChange`;
  - inside `RoutePanel`: `current: number`, `selectOnly(i: number): void`, and the state pair `[selecting, setSelecting]`, which Task 4 uses;
  - each selected row carries `data-selected="true"`, and the current one `aria-current="true"`;
  - in `RoutePanel.test.tsx`: `mountSelecting(initial, over?, render?)`, which Task 4 uses.

- [ ] **Step 1: Adapt the existing panel tests to the new props**

In `src/components/route/RoutePanel.test.tsx`, replace the `mount` helper with these two, so a test that holds the selection shares its defaults:

```tsx
/** What the panel is given unless a test says otherwise. */
const defaultsWith = ({ actions, listActions }: ReturnType<typeof recorder>): React.ComponentProps<typeof RoutePanel> => ({
  slug: SLUG,
  lookup,
  route: routeWith(2),
  actions,
  routeList: oneRoute,
  listActions,
  selection: [0],
  onSelectionChange: () => {},
  hoveredPull: null,
  onHoverPull: () => {},
  onFocusMob: () => {},
  onHoverMob: () => {},
  collab: offline,
  onJoinRoom: () => {},
  onLeaveRoom: () => {},
  onResumeRoom: () => {},
  onSetIdentity: () => {},
  pendingRoom: null,
})

const mount = (
  over: Partial<React.ComponentProps<typeof RoutePanel>> = {},
  render: typeof renderEn = renderEn,
) => {
  const recorded = recorder()
  const result = render(<RoutePanel {...defaultsWith(recorded)} {...over} />)
  return { ...result, calls: recorded.calls }
}

/**
 * The panel with its selection held the way the page holds it, so one click builds on the last.
 * `asked` lists every selection the panel asked for.
 */
const mountSelecting = (
  initial: number[],
  over: Partial<React.ComponentProps<typeof RoutePanel>> = {},
  render: typeof renderEn = renderEn,
) => {
  const recorded = recorder()
  const asked: number[][] = []
  function Held() {
    const [selection, setSelection] = useState(initial)
    return (
      <RoutePanel
        {...defaultsWith(recorded)}
        {...over}
        selection={selection}
        onSelectionChange={(next) => {
          asked.push(next)
          setSelection(next)
        }}
      />
    )
  }
  return { ...render(<Held />), calls: recorded.calls, asked }
}
```

Add `import { useState } from 'react'` to the imports.

Then, in the rest of the file:

- every `currentPull={0}` becomes `selection={[0]}`, and every `onCurrentPullChange={() => {}}` becomes `onSelectionChange={() => {}}` (four panels written out in full);
- in `marks the current pull`, `mount({ currentPull: 1 })` becomes `mount({ selection: [1] })`;
- each recorder of the current pull records whole selections instead:

| Test | Recorder | Expectation |
| --- | --- | --- |
| `selects a pull when it is clicked` | `const picked: number[][] = []`, `onSelectionChange: (s) => picked.push(s)` | `expect(picked).toEqual([[1]])` |
| `follows the pull that moved, so the selection does not jump to a neighbour` | same | `expect(picked).toEqual([[2]])` |
| `does not select the pull when acting on its buttons` | same | `expect(picked).toEqual([[0]])`, its comment kept |
| `does not select the pull when its menu opens` | same | `expect(picked).toEqual([])` |
| `%s on the second pull reaches the document and makes the right pull current` | same | `expect(picked).toEqual([[current]])` |
| `opens a route chosen from it, on that route’s last pull` | `const pulls: number[][] = []`, `onSelectionChange: (s) => pulls.push(s)` | `expect(pulls).toEqual([[2]])` |
| the import report test that ends on `expect(pulls.at(-1)).toBe(2)` | same | `expect(pulls.at(-1)).toEqual([2])` |

- [ ] **Step 2: Write the failing panel tests**

Add this `describe` to `src/components/route/RoutePanel.test.tsx`, after `describe('Pull actions', …)`:

```tsx
describe('Selecting several pulls', () => {
  const rowOf = (container: HTMLElement, i: number) => container.querySelector(`[data-pull-row="${i}"]`) as HTMLElement
  const five = { route: routeWith(5) }
  const selectSeveral = () => screen.getByRole('button', { name: 'Select several' })

  it('adds a pull with Ctrl+click, and takes it off with another', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(rowOf(container, 3), { ctrlKey: true })
    fireEvent.click(rowOf(container, 1), { ctrlKey: true })
    fireEvent.click(rowOf(container, 3), { ctrlKey: true })
    expect(asked).toEqual([[0, 3], [0, 3, 1], [0, 1]])
  })

  it('reads Cmd as Ctrl, for a Mac', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(rowOf(container, 2), { metaKey: true })
    expect(asked).toEqual([[0, 2]])
  })

  it('selects a range with Shift+click, from the current pull', () => {
    const { container, asked } = mountSelecting([0, 4], five)
    fireEvent.click(rowOf(container, 2), { shiftKey: true })
    expect(asked).toEqual([[0, 4, 3, 2]])
  })

  it('goes back to one pull on a plain click', () => {
    const { container, asked } = mountSelecting([0, 4], five)
    fireEvent.click(rowOf(container, 4))
    expect(asked).toEqual([[4]])
  })

  it('keeps a Shift+click from selecting the text between two rows, and leaves other presses alone', () => {
    const { container } = mountSelecting([0], five)
    // `fireEvent` answers false when a handler prevented the event's default.
    expect(fireEvent.mouseDown(rowOf(container, 2), { shiftKey: true })).toBe(false)
    expect(fireEvent.mouseDown(rowOf(container, 2))).toBe(true)
  })

  it('shows the current pull apart from the other selected ones', () => {
    const { container } = mountSelecting([2, 0], five)
    const [current, selected, neither] = [0, 2, 1].map((i) => rowOf(container, i))

    expect(current.className).toContain('border-gold-500')
    expect(current.className).toContain('bg-gold-500/10')
    expect(current.getAttribute('data-selected')).toBe('true')
    expect(current.getAttribute('aria-current')).toBe('true')

    expect(selected.className).toContain('border-gold-500')
    expect(selected.className).not.toContain('bg-gold-500/10')
    expect(selected.getAttribute('data-selected')).toBe('true')
    expect(selected.getAttribute('aria-current')).toBeNull()

    expect(neither.className).not.toContain('border-gold-500')
    expect(neither.getAttribute('data-selected')).toBeNull()
  })

  it('selects by plain clicks while Select several is on, for a reader with no keyboard', () => {
    const { container, asked } = mountSelecting([0], five)
    expect(selectSeveral().getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(selectSeveral())
    expect(selectSeveral().getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(rowOf(container, 3))
    fireEvent.click(rowOf(container, 0))
    expect(asked).toEqual([[0, 3], [3]])
  })

  it('still selects a range with Shift while Select several is on', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(selectSeveral())
    fireEvent.click(rowOf(container, 2), { shiftKey: true })
    expect(asked).toEqual([[0, 1, 2]])
  })

  it('keeps the selection when Select several is turned off, and the next click selects one pull', () => {
    const { container, asked } = mountSelecting([0], five)
    fireEvent.click(selectSeveral())
    fireEvent.click(rowOf(container, 3))
    fireEvent.click(selectSeveral())
    expect(selectSeveral().getAttribute('aria-pressed')).toBe('false')
    expect(asked).toEqual([[0, 3]])
    expect(container.querySelectorAll('[data-pull-row][data-selected]')).toHaveLength(2)

    fireEvent.click(rowOf(container, 1))
    expect(asked.at(-1)).toEqual([1])
  })

  it.each([
    ['+ Pull', () => fireEvent.click(screen.getByText('+ Pull')), [5]],
    ['Move up', () => fireEvent.click(screen.getAllByTitle('Move up')[2]), [1]],
    ['Move down', () => fireEvent.click(screen.getAllByTitle('Move down')[2]), [3]],
    ['Delete', () => fireEvent.click(screen.getAllByText('Delete')[2]), [1]],
  ])('goes back to one pull after %s, which acts on one', (_name, press, left) => {
    const { asked } = mountSelecting([0, 4], five)
    press()
    expect(asked).toEqual([left])
  })

  it('says how in the reader’s language', () => {
    mountSelecting([0], five, renderFr)
    expect(screen.getByRole('button', { name: 'Sélectionner plusieurs' })).toBeDefined()
    expect(screen.getByText(/pull courant.*Ctrl\+clic et Shift\+clic/)).toBeDefined()
  })
})
```

- [ ] **Step 3: Write the failing page tests**

Add this `describe` to `src/routes/DungeonPage.test.tsx`, before `describe('The route list', …)`:

```tsx
describe('Selecting several pulls', () => {
  const EMPTY = 'empty — click a pack on the map'
  const packs = [...lookup.packs.values()]

  const rows = (container: HTMLElement) => [...container.querySelectorAll('[data-pull-row]')]
  const row = (container: HTMLElement, i: number) => rows(container)[i]
  const indices = (container: HTMLElement, selector: string) =>
    [...container.querySelectorAll(selector)].map((r) => Number(r.getAttribute('data-pull-row')))
  /** The selected rows, in the list's order. */
  const selected = (container: HTMLElement) => indices(container, '[data-pull-row][data-selected]')
  const current = (container: HTMLElement) => indices(container, '[data-pull-row][aria-current]')
  const clickPack = (container: HTMLElement, i: number) => {
    const { enemyIdx, cloneIdx } = packs[i].members[0]
    fireEvent.click(container.querySelector(`[data-clone="${cloneKey(enemyIdx, cloneIdx)}"]`)!)
  }

  /** The route page with three empty pulls, the last one current, as `+ Pull` leaves it. */
  async function openThreePulls() {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByText('+ Pull'))
    fireEvent.click(screen.getByText('+ Pull'))
    expect(rows(container)).toHaveLength(3)
    expect(selected(container)).toEqual([2])
    return container
  }

  it('feeds a pack clicked on the map to the pull selected last', async () => {
    const container = await openThreePulls()
    fireEvent.click(row(container, 0), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 2])
    expect(current(container)).toEqual([0])
    clickPack(container, 0)
    expect(row(container, 0).textContent).not.toContain(EMPTY)
    expect(row(container, 2).textContent).toContain(EMPTY)

    // Taken off the selection, it no longer takes what the map is clicked for.
    fireEvent.click(row(container, 0), { ctrlKey: true })
    expect(current(container)).toEqual([2])
    const before = row(container, 0).textContent
    clickPack(container, 1)
    expect(row(container, 2).textContent).not.toContain(EMPTY)
    expect(row(container, 0).textContent).toBe(before)
  })

  it('selects one pull when its outline is clicked on the map', async () => {
    const container = await openThreePulls()
    fireEvent.click(row(container, 0), { ctrlKey: true })
    clickPack(container, 0)
    fireEvent.click(row(container, 1), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 1, 2])

    fireEvent.click(container.querySelector('[data-pull="0"]')!)
    expect(selected(container)).toEqual([0])
  })

  it('keeps the current pull alone on joining a session and on leaving it', async () => {
    const container = await openThreePulls()
    fireEvent.click(row(container, 0), { ctrlKey: true })
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByText('Open a session with this route'))
    expect(selected(container)).toEqual([0])

    fireEvent.click(row(container, 1), { ctrlKey: true })
    expect(selected(container)).toEqual([0, 1])
    fireEvent.click(screen.getByText('Leave'))
    expect(selected(container)).toEqual([1])
  })

  it('never shows a pull a peer has deleted as selected', async () => {
    // A real peer over the in-process channel, as in 'is withdrawn from a peer when Escape drops the
    // tool mid-drag' above.
    const peer = renderHook(() => useRouteDoc(SLUG, lookup.dungeon.mdtIndex))
    act(() => {
      peer.result.current.actions.addPull()
      peer.result.current.actions.addPull()
    })
    act(() => peer.result.current.joinRoom('SELDEL', 'host'))

    const { container } = await openEn(at(`/d/${SLUG}/route?room=SELDEL`))
    fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), { target: { value: 'Rwl' } })
    fireEvent.click(screen.getByRole('button', { name: /join room seldel/i }))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    fireEvent.click(row(container, 1))
    fireEvent.click(row(container, 2), { ctrlKey: true })
    expect(selected(container)).toEqual([1, 2])

    act(() => peer.result.current.actions.removePull(2))
    await waitFor(() => expect(rows(container)).toHaveLength(2))
    expect(selected(container)).toEqual([1])
    expect(current(container)).toEqual([1])

    act(() => peer.result.current.actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(1))
    expect(current(container)).toEqual([0])
    peer.unmount()
  })
})
```

- [ ] **Step 4: Run both files to see the new tests fail**

Run: `npx vitest run src/components/route/RoutePanel.test.tsx src/routes/DungeonPage.test.tsx`
Expected: FAIL. The new tests fail because no row carries `data-selected` and no *Select several* button exists. The adapted tests that read a selection fail too, since the panel still takes the old props.

- [ ] **Step 5: Add the strings**

In `src/lib/i18n/en.ts`, after `'route.pulls'`:

```ts
  'route.selectSeveral': 'Select several',
```

and replace the sentence of `'route.hint'` with:

```ts
    'Click a pack on the map to add it to the current pull. Ctrl+click targets a single mob. Clicking again removes it. In the list, Ctrl+click and Shift+click select several pulls.',
```

In `src/lib/i18n/fr.ts`, after `'route.pulls'`:

```ts
  'route.selectSeveral': 'Sélectionner plusieurs',
```

and replace the sentence of `'route.hint'` with:

```ts
    'Clique un pack sur la carte pour l’ajouter au pull courant. Ctrl+clic ne vise qu’un seul mob. Cliquer à nouveau retire. Dans la liste, Ctrl+clic et Shift+clic sélectionnent plusieurs pulls.',
```

- [ ] **Step 6: Change the panel**

In `src/components/route/RoutePanel.tsx`:

1. Import the logic, after the `routeStore` import:

```ts
import { clickPull, currentOf } from '../../lib/pullSelection'
```

2. In `Props`, replace `currentPull` and `onCurrentPullChange` with:

```ts
  /** The selected pulls in click order, never empty: the last is the current pull, which the map feeds. */
  selection: number[]
  onSelectionChange: (selection: number[]) => void
```

and destructure `selection, onSelectionChange` in their place.

3. After the `menuFor` block (the `if (seenPulls !== …)` statement), add:

```ts
  /** Whether a plain click adds and removes pulls, as Ctrl+click does: a phone has no Ctrl. */
  const [selecting, setSelecting] = useState(false)

  const current = currentOf(selection)
  const selectOnly = (i: number) => onSelectionChange([i])
```

4. Replace every remaining call `onCurrentPullChange(…)` with `selectOnly(…)`, its argument unchanged: in `runPullAction`, `handlePicks`, `runListAction`, `handleImport`, `handleAcceptRoute`, the `+ Pull` button, the row's `onDrop`, its ▲, ▼ and Delete buttons, and the import section's Clear button. The row's own `onClick` changes in point 6.

5. Replace the list's heading

```tsx
        <h3 className="mb-2 text-[10px] font-bold tracking-widest text-ink-400">
          {t('route.pulls', { n: route.pulls.length })}
        </h3>
```

with

```tsx
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-[10px] font-bold tracking-widest text-ink-400">
            {t('route.pulls', { n: route.pulls.length })}
          </h3>
          <button
            type="button"
            aria-pressed={selecting}
            onClick={() => setSelecting(!selecting)}
            className={`rounded border px-2 py-1 text-[10px] transition ${
              selecting
                ? 'border-gold-400 bg-gold-500/15 text-gold-400'
                : 'border-ink-700 text-ink-400 hover:border-gold-500 hover:text-gold-400'
            }`}
          >
            {t('route.selectSeveral')}
          </button>
        </div>
```

6. In the row: replace `const active = i === currentPull` with

```ts
            const active = i === current
            const selected = selection.includes(i)
```

add these two attributes after `data-pull-row={i}`:

```tsx
                data-selected={selected ? 'true' : undefined}
                aria-current={active ? 'true' : undefined}
```

replace `onClick={() => onCurrentPullChange(i)}` with

```tsx
                // Shift+click would otherwise also select the page's text between two rows.
                onMouseDown={(e) => {
                  if (e.shiftKey) e.preventDefault()
                }}
                onClick={(e) =>
                  onSelectionChange(
                    clickPull(selection, i, {
                      toggle: e.ctrlKey || e.metaKey || (selecting && !e.shiftKey),
                      range: e.shiftKey,
                    }),
                  )
                }
```

and, in its `className`, insert the selected case after the active one:

```tsx
                  active
                    ? 'border-gold-500 bg-gold-500/10'
                    : selected
                      ? 'border-gold-500 bg-ink-850'
                      : hoveredPull === i
                        ? 'border-ink-600 bg-ink-800'
                        : 'border-ink-700 bg-ink-850'
```

- [ ] **Step 7: Change the page**

In `src/routes/DungeonPage.tsx`:

1. Import the logic, after the `tips` import:

```ts
import { currentOf, withinRoute } from '../lib/pullSelection'
```

2. Replace `const [currentPull, setCurrentPull] = useState(0)` with:

```ts
  /** The pulls last selected, in click order. Local, as the brush is: a peer selects their own. */
  const [lastSelection, setSelection] = useState<number[]>([0])
```

3. After the `useRouteDoc` call, add:

```ts
  /** What of it the route still has: a peer can delete a pull it names. */
  const selection = withinRoute(lastSelection, route.pulls.length)
  /** The pull a mob clicked on the map goes to. */
  const currentPull = currentOf(selection)

  /** Joining or leaving a session can put another route on screen, where the other pulls selected
      would be whichever ones sit at the same places. */
  const keepCurrentPull = useCallback(() => setSelection((s) => s.slice(-1)), [])
```

4. Replace `handleLeaveRoom` with:

```ts
  const handleJoinRoom = useCallback(
    (code: string, as: 'host' | 'guest') => {
      keepCurrentPull()
      joinRoom(code, as)
    },
    [joinRoom, keepCurrentPull],
  )

  const handleLeaveRoom = useCallback(() => {
    keepCurrentPull()
    setDeclined(room)
    leaveRoom()
  }, [leaveRoom, room, keepCurrentPull])
```

If a comment stands above `handleLeaveRoom`, keep it above `handleLeaveRoom`.

5. `onPullClick={setCurrentPull}` becomes `onPullClick={(i) => setSelection([i])}`.

6. On `RoutePanel`, replace the two old props with `selection={selection}` and `onSelectionChange={setSelection}`, and `onJoinRoom={joinRoom}` with `onJoinRoom={handleJoinRoom}`.

`handleCloneClick` already passes `currentPull` to `toggleClones` and does not change.

- [ ] **Step 8: Run both files to see them pass**

Run: `npx vitest run --reporter=verbose src/components/route/RoutePanel.test.tsx src/routes/DungeonPage.test.tsx`
Expected: PASS, no warning printed.

- [ ] **Step 9: Typecheck, run the whole suite, then commit**

Run: `npm run typecheck`, then `npm test`.
Expected: exit 0 for both.

Stage the six files by name. Message:

```
Select several pulls in the route panel

Ctrl+click adds or removes a pull, Shift+click adds a range, and a button
does it by plain clicks and taps, since a phone has neither key. The last
pull selected is the current one, which the map feeds, and its row is
shown apart because the map does not show it. Joining or leaving a
session keeps that one alone: the route on screen may be another.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 4: The menu for several pulls

**Files:**
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Modify: `src/components/route/PullMenu.tsx`
- Modify: `src/components/route/RoutePanel.tsx`
- Test: `src/components/route/PullMenu.test.tsx`, `src/components/route/RoutePanel.test.tsx`

**Interfaces:**
- Consumes: `openMenuOn`, `pullAfterMerge`, `pullAfterDelete` (Task 1); `mergePulls`, `clearPulls`, `removePulls` (Task 2); `current`, `selectOnly`, `setSelecting`, `mountSelecting` (Task 3).
- Produces:
  - `PullMenu` prop `several: boolean`;
  - `type PullMenuAction = 'insertBefore' | 'insertAfter' | 'mergeUp' | 'mergeDown' | 'merge' | 'clear' | 'delete'`.

- [ ] **Step 1: Write the failing menu tests**

In `src/components/route/PullMenu.test.tsx`, give the harness the new prop:

```tsx
/** Holds the open state as `RoutePanel` does, and records the entries chosen. */
function Harness({
  index,
  count,
  several,
  chosen,
}: {
  index: number
  count: number
  several: boolean
  chosen: PullMenuAction[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <p>Somewhere else</p>
      {/* Stops its presses the way the map's drawing surface does. */}
      <p onPointerDown={(e) => e.stopPropagation()}>A surface that keeps its presses</p>
      <PullMenu
        index={index}
        count={count}
        several={several}
        open={open}
        onOpenChange={setOpen}
        onAction={(a) => chosen.push(a)}
      />
    </div>
  )
}

const mount = (index = 1, count = 3, render: typeof renderEn = renderEn, several = false) => {
  const chosen: PullMenuAction[] = []
  render(<Harness index={index} count={count} several={several} chosen={chosen} />)
  return chosen
}
```

and add, at the end of `describe('PullMenu', …)`:

```tsx
  it('offers, for several pulls, MDT’s shorter list, wherever the pull sits', () => {
    mount(0, 3, renderEn, true)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge', 'Clear pulls', 'Delete'])
  })

  it('reports each entry of the list for several pulls under its own name', () => {
    const chosen = mount(1, 3, renderEn, true)
    for (const label of ['Insert before', 'Insert after', 'Merge', 'Clear pulls', 'Delete']) {
      fireEvent.click(toggle())
      fireEvent.click(within(menu()).getByRole('button', { name: label }))
    }
    expect(chosen).toEqual(['insertBefore', 'insertAfter', 'merge', 'clear', 'delete'])
  })

  it('names the list for several pulls as MDT does in French', () => {
    mount(1, 3, renderFr, true)
    fireEvent.click(screen.getByRole('button', { name: 'Actions du pull' }))
    expect(entryNames()).toEqual(['Insérer avant', 'Insérer après', 'Fusionner', 'Effacer les pulls', 'Supprimer'])
  })
```

- [ ] **Step 2: Write the failing panel tests**

In `src/components/route/RoutePanel.test.tsx`, add to `recorder`'s actions, beside `mergePull` and `clearPull`:

```ts
    mergePulls: log('mergePulls'),
    clearPulls: log('clearPulls'),
    removePulls: log('removePulls'),
```

In `describe('Pull menu', …)`, opening a menu now selects its pull, as MDT does and as the design's decision 5 records. Replace the test `does not select the pull when its menu opens` with:

```tsx
  it('selects the pull its menu opens on, in place of the one selected', () => {
    const { container, asked } = mountSelecting([0], { route: routeWith(3) })
    openMenu(container, 2)
    expect(asked).toEqual([[2]])
    expect(within(rowOf(container, 2)).getByRole('button', { name: 'Merge up' })).toBeDefined()
  })

  it('asks for no other selection when it opens on the pull already selected', () => {
    const { container, asked } = mountSelecting([2], { route: routeWith(3) })
    openMenu(container, 2)
    expect(asked).toEqual([])
  })
```

and, in the `it.each` test below it, mount the panel with the second pull selected, so that only the entry's own selection is recorded: add `selection: [1],` to its `mount({ … })` call.

Then add this `describe` after `describe('Pull menu', …)`:

```tsx
describe('The menu of several pulls', () => {
  const rowOf = (container: HTMLElement, i: number) => container.querySelector(`[data-pull-row="${i}"]`) as HTMLElement
  const openMenu = (container: HTMLElement, i: number) =>
    fireEvent.click(within(rowOf(container, i)).getByRole('button', { name: 'Pull actions' }))
  // Scoped to the menu: every row carries a *Delete* button of its own.
  const entry = (name: string) => within(screen.getByTestId('pull-menu')).getByRole('button', { name })
  const five = { route: routeWith(5) }

  // Pulls 1, 4 and 2 selected in that order, the menu open on 4. Each result differs from what a
  // mix-up of the clicked pull, the current one and the list's order would give.
  it.each([
    ['Insert before', 'addPull(4)', 4],
    ['Insert after', 'addPull(5)', 5],
    ['Merge', 'mergePulls([1,2], 4)', 2],
    ['Clear pulls', 'clearPulls([1,4,2])', 2],
    ['Delete', 'removePulls([1,4,2])', 1],
  ])('%s acts on the selection and leaves one pull selected', (name, call, left) => {
    const { container, calls, asked } = mountSelecting([1, 4, 2], five)
    openMenu(container, 4)
    fireEvent.click(entry(name))
    expect(calls).toEqual([call])
    expect(asked).toEqual([[left]])
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('takes in the pull a right-click opens it on, when several are selected already', () => {
    const { container, calls, asked } = mountSelecting([1, 4], five)
    fireEvent.contextMenu(rowOf(container, 3))
    expect(asked).toEqual([[1, 4, 3]])
    fireEvent.click(entry('Merge'))
    expect(calls).toEqual(['mergePulls([1,4], 3)'])
    expect(asked.at(-1)).toEqual([2])
  })

  it('turns Select several off once an entry is chosen, and not before', () => {
    const { container } = mountSelecting([0], five)
    const selectSeveral = screen.getByRole('button', { name: 'Select several' })
    fireEvent.click(selectSeveral)
    fireEvent.click(rowOf(container, 1))
    openMenu(container, 1)
    expect(selectSeveral.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(entry('Merge'))
    expect(selectSeveral.getAttribute('aria-pressed')).toBe('false')
  })
})
```

- [ ] **Step 3: Run both files to see them fail**

Run: `npx vitest run src/components/route/PullMenu.test.tsx src/components/route/RoutePanel.test.tsx`
Expected: FAIL. The list for several pulls is still the single one, so `Merge`, `Clear pulls` and `Delete` are not found, and opening a menu asks for no selection.

- [ ] **Step 4: Add the strings**

In `src/lib/i18n/en.ts`, after `'route.mergeDown'`:

```ts
  'route.merge': 'Merge',
```

and after `'route.clearPull'`:

```ts
  'route.clearPulls': 'Clear pulls',
```

In `src/lib/i18n/fr.ts`, at the same places:

```ts
  'route.merge': 'Fusionner',
```

```ts
  'route.clearPulls': 'Effacer les pulls',
```

- [ ] **Step 5: Change the menu**

In `src/components/route/PullMenu.tsx`:

1. The two `ABOUTME` lines become:

```ts
// ABOUTME: A pull's menu: insert beside it, merge or clear it, or act on every pull selected with it.
// ABOUTME: Says only which entry was chosen; the route panel decides what each one does.
```

2. The type becomes:

```ts
export type PullMenuAction = 'insertBefore' | 'insertAfter' | 'mergeUp' | 'mergeDown' | 'merge' | 'clear' | 'delete'
```

3. In `Props`, after `count`:

```ts
  /** Whether the menu acts on several selected pulls, this one among them. */
  several: boolean
```

and destructure `several` after `count`.

4. In the component's doc comment, replace its first paragraph with:

```ts
 * MDT's pull menu (`Modules/SidebarModel.lua:376-403`). For one pull, it leaves out what the row's
 * footer already carries: Move up, Move down and Delete are buttons there. For several selected
 * pulls, it is MDT's shorter list, Delete included, since the row's button deletes its own row. Reset
 * Preset is in neither: it is the import section's Clear.
```

5. Replace the `entries` constant and its comment with:

```ts
  type Entry = { action: PullMenuAction; label: string }
  // MDT leaves out a merge with no neighbour to merge into (`SidebarModel.lua:390-397`).
  const merges: Entry[] = several
    ? [{ action: 'merge', label: t('route.merge') }]
    : [
        ...(index > 0 ? [{ action: 'mergeUp' as const, label: t('route.mergeUp') }] : []),
        ...(index < count - 1 ? [{ action: 'mergeDown' as const, label: t('route.mergeDown') }] : []),
      ]
  const entries: Entry[] = [
    { action: 'insertBefore', label: t('route.insertBefore') },
    { action: 'insertAfter', label: t('route.insertAfter') },
    ...merges,
  ]
  /** Below the line: what empties pulls, or takes them off the route. */
  const removals: Entry[] = several
    ? [
        { action: 'clear', label: t('route.clearPulls') },
        { action: 'delete', label: t('common.delete') },
      ]
    : [{ action: 'clear', label: t('route.clearPull') }]
```

6. Replace the single *Clear pull* button under the `<hr>` with:

```tsx
          {removals.map(({ action, label }) => (
            <button key={action} type="button" className={ENTRY_CLASS} onClick={() => choose(action)}>
              {label}
            </button>
          ))}
```

- [ ] **Step 6: Change the panel**

In `src/components/route/RoutePanel.tsx`:

1. The import from `pullSelection` becomes:

```ts
import { clickPull, currentOf, openMenuOn, pullAfterDelete, pullAfterMerge } from '../../lib/pullSelection'
```

2. After `selectOnly`, add:

```ts
  /** Whether pull `i`'s menu acts on the whole selection. */
  const actsOnSeveral = (i: number) => selection.length > 1 && selection.includes(i)

  const openMenu = (i: number) => {
    const next = openMenuOn(selection, i)
    if (next !== selection) onSelectionChange(next)
    setMenuFor(i)
  }
```

3. Replace `runPullAction` and its comment with:

```ts
  /**
   * What an entry of a pull's menu does to the document, and the pull selected afterwards: the one
   * MDT selects (`Modules/Pulls.lua:330`, `339`, `380`, `402`). A merged pull sits where its
   * destination does among the pulls left.
   */
  const runPullAction = (i: number, action: PullMenuAction) => {
    switch (action) {
      case 'insertBefore':
        actions.addPull(i)
        selectOnly(i)
        break
      case 'insertAfter':
        actions.addPull(i + 1)
        selectOnly(i + 1)
        break
      case 'mergeUp':
        actions.mergePull(i, i - 1)
        selectOnly(i - 1)
        break
      case 'mergeDown':
        actions.mergePull(i, i + 1)
        selectOnly(i)
        break
      case 'merge':
        actions.mergePulls(
          selection.filter((p) => p !== i),
          i,
        )
        selectOnly(pullAfterMerge(selection, i))
        break
      case 'clear':
        if (actsOnSeveral(i)) {
          actions.clearPulls(selection)
          selectOnly(current)
        } else {
          actions.clearPull(i)
          selectOnly(i)
        }
        break
      case 'delete':
        actions.removePulls(selection)
        selectOnly(pullAfterDelete(selection, i, route.pulls.length))
        break
    }
    setSelecting(false)
  }
```

4. In the row's `onContextMenu`, `setMenuFor(i)` becomes `openMenu(i)`.

5. On `PullMenu`, add `several={actsOnSeveral(i)}` after `count`, and `onOpenChange` becomes:

```tsx
                    onOpenChange={(open) => (open ? openMenu(i) : setMenuFor(null))}
```

- [ ] **Step 7: Run both files to see them pass**

Run: `npx vitest run --reporter=verbose src/components/route/PullMenu.test.tsx src/components/route/RoutePanel.test.tsx`
Expected: PASS, no warning printed.

- [ ] **Step 8: Typecheck, run the whole suite, then commit**

Run: `npm run typecheck`, then `npm test`.
Expected: exit 0 for both.

Stage the six files by name. Message:

```
Merge, clear and delete several pulls from their menu

With several pulls selected, a pull's menu becomes MDT's shorter list and
acts on all of them. Opening it selects the pull it opens on, or adds that
pull to several, as MDT does: the menu always acts on the pull under it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 5: End-to-end scenarios and documentation

**Files:**
- Create: `e2e/pulls.ts`, `e2e/pull-selection.spec.ts`
- Modify: `e2e/pulls.spec.ts`, `README.md`, `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: `data-pull-row`, `data-selected`, `aria-current`, the *Select several* button (Task 3), the menu entries (Task 4).
- Produces: nothing other tasks use.

- [ ] **Step 1: Share the row helpers**

Create `e2e/pulls.ts` by moving `EMPTY`, `rows`, `rowTexts`, `forcesOf`, `pullsAsRead` and `importString` out of `e2e/pulls.spec.ts`, their comments kept, and adding the export both scenarios import:

```ts
// ABOUTME: Reads the route panel's pull rows as a reader sees them, for the scenarios that edit pulls.
// ABOUTME: Holds the real export those scenarios start from, and how it is pasted in.

import fs from 'node:fs'
import type { Page } from '@playwright/test'

/** The real export, an Altar of Fangs route of 15 pulls (`codec.test.ts` pins both facts). */
export const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export.txt', 'utf8').trim()
export const SLUG = 'altar-of-fangs'
export const PULLS = 15
export const EMPTY = 'empty — click a pack on the map'

export const rows = (page: Page) => page.locator('[data-pull-row]')
/** Every row as a reader sees it: its mobs, its forces, its health. */
export const rowTexts = (page: Page) => rows(page).allInnerTexts()
/** The forces a row adds, read from its `+N · P%`. */
export async function forcesOf(page: Page, row: number) {
  const text = await rows(page).nth(row).innerText()
  return Number(text.match(/\+(\d+) ·/)![1])
}

/**
 * What each row says about its pull, in a form an MDT string keeps: its mob groups in any order,
 * its forces and its health. The string groups a pull's clones by mob index, so a route read back
 * from it lists a pull's mobs in that order, whatever order the session showed them in.
 */
export const pullsAsRead = (page: Page) =>
  rows(page).evaluateAll((items) =>
    items.map((li) => {
      const [, mobs, forces] = [...li.querySelector('div')!.querySelectorAll(':scope > span')].map(
        (span) => span.textContent ?? '',
      )
      const health = li.querySelector('[data-testid="pull-health"]')?.textContent ?? ''
      return { mobs: mobs.split(', ').sort(), forces, health }
    }),
  )

export async function importString(page: Page, mdt: string) {
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}
```

In `e2e/pulls.spec.ts`, delete those definitions and the `fs` import, and import what the test uses:

```ts
import { expect, test } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rowTexts, rows } from './pulls'
```

- [ ] **Step 2: Write the scenarios**

Create `e2e/pull-selection.spec.ts`:

```ts
// ABOUTME: Several pulls selected and acted on at once, in real browsers: by mouse beside a peer, whose
// ABOUTME: list and whose MDT string follow, and by touch on a phone, which has no Ctrl and no Shift.

import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rowTexts, rows } from './pulls'

const DESKTOP = { width: 1280, height: 720 }
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

/** A row's first line. Its footer is buttons, which do not select the row. */
const line = (page: Page, row: number) => rows(page).nth(row).locator(':scope > div').first()
const menu = (page: Page) => page.getByTestId('pull-menu')

/** The selected rows in the list's order, and the current one. */
const selection = (page: Page) =>
  rows(page).evaluateAll((items) => ({
    selected: items.flatMap((li, i) => (li.hasAttribute('data-selected') ? [i] : [])),
    current: items.findIndex((li) => li.getAttribute('aria-current') === 'true'),
  }))

test.describe('with a mouse', () => {
  test.use({ viewport: DESKTOP })

  test('pulls selected with Ctrl and Shift merge for a peer, and in the MDT string', async ({ page, browser }) => {
    await openSession(page, SLUG, 'Planner')
    await page.getByRole('button', { name: 'Copy the link' }).click()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    const room = link.slice(link.indexOf('?room=') + '?room='.length)
    expect(room, 'the copied link should carry a room code').toBeTruthy()

    const watcherContext = await newParticipant(browser, DESKTOP)
    const watcher = await watcherContext.newPage()
    await acceptInvitation(watcher, SLUG, room, 'Watcher')

    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    await expect(rows(watcher)).toHaveCount(PULLS)

    await line(page, 1).click()
    await line(page, 3).click({ modifiers: ['ControlOrMeta'] })
    await line(page, 5).click({ modifiers: ['Shift'] })
    expect(await selection(page)).toEqual({ selected: [1, 3, 4, 5], current: 5 })
    expect(await page.evaluate(() => String(getSelection())), 'no text selected along with the rows').toBe('')
    // Each reader selects for themselves.
    expect((await selection(watcher)).selected).toHaveLength(1)

    let united = 0
    for (const i of [1, 3, 4, 5]) united += await forcesOf(page, i)
    await line(page, 4).click({ button: 'right' })
    await menu(page).getByRole('button', { name: 'Merge', exact: true }).click()

    // Into pull 4, which two selected pulls sat above.
    await expect(rows(page)).toHaveCount(PULLS - 3)
    expect(await selection(page)).toEqual({ selected: [2], current: 2 })
    expect(await forcesOf(page, 2)).toBe(united)
    await expect.poll(() => rowTexts(watcher)).toEqual(await rowTexts(page))

    await page.getByRole('button', { name: 'Copy MDT string' }).click()
    const exported = await page.evaluate(() => navigator.clipboard.readText())
    const readerContext = await newParticipant(browser, DESKTOP)
    const reader = await readerContext.newPage()
    await reader.goto(`./#/d/${SLUG}/route`)
    await importString(reader, exported)
    await expect(rows(reader)).toHaveCount(PULLS - 3)
    expect(await pullsAsRead(reader)).toEqual(await pullsAsRead(page))

    await watcherContext.close()
    await readerContext.close()
  })
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('pulls are selected by touch, cleared and deleted, with their menu inside the screen', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const selectSeveral = page.getByRole('button', { name: 'Select several' })

    await line(page, 1).tap()
    await selectSeveral.tap()
    await line(page, 3).tap()
    expect(await selection(page)).toEqual({ selected: [1, 3], current: 3 })

    await rows(page).nth(1).getByRole('button', { name: 'Pull actions' }).tap()
    const box = (await menu(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.viewport.width)
    await menu(page).getByRole('button', { name: 'Clear pulls' }).tap()
    await expect(rows(page).nth(1)).toContainText(EMPTY)
    await expect(rows(page).nth(3)).toContainText(EMPTY)
    await expect(rows(page).nth(2)).not.toContainText(EMPTY)
    await expect(selectSeveral).toHaveAttribute('aria-pressed', 'false')
    expect(await selection(page)).toEqual({ selected: [3], current: 3 })

    const kept = (await rowTexts(page)).filter((_, i) => i !== 1 && i !== 3)
    await selectSeveral.tap()
    await line(page, 1).tap()
    await rows(page).nth(1).getByRole('button', { name: 'Pull actions' }).tap()
    await menu(page).getByRole('button', { name: 'Delete', exact: true }).tap()
    await expect(rows(page)).toHaveCount(PULLS - 2)
    expect(await selection(page)).toEqual({ selected: [0], current: 0 })
    // The two cleared rows are gone, and nothing else changed but the numbers: neither held forces.
    const withoutNumber = (text: string) => text.replace(/^\d+\s+/, '')
    expect((await rowTexts(page)).map(withoutNumber)).toEqual(kept.map(withoutNumber))
  })
})
```

- [ ] **Step 3: Run the pull scenarios**

Run in the background, output to a file: `npm run test:e2e -- e2e/pulls.spec.ts e2e/pull-selection.spec.ts`
Expected: PASS, 3 tests.

If Playwright says port 8787 or 4173 is already used, another worktree is running its own suite. Wait for it and run again. Never stop a process you did not start.

- [ ] **Step 4: Watch each new scenario fail**

A scenario that cannot fail proves nothing, and the code is already in place, so break it on purpose, one break at a time:

1. In `RoutePanel.tsx`, in the row's `onClick`, change `range: e.shiftKey` to `range: false`. Run the mouse scenario with `-g "with a mouse"`. Expected: FAIL on the selection after Shift+click. Restore the line.
2. In the same handler, change `(selecting && !e.shiftKey)` to `false`. Run the touch scenario with `-g "on a phone"`. Expected: FAIL on the selection after the second tap. Restore the line.

Run `git diff --stat -- src` afterwards. Expected: no output.

- [ ] **Step 5: Update the README**

In `README.md`, in the route editor's list, after the bullet on a pull's menu (it ends "A merged pull keeps the colour of the pull it merged into;"), add:

```markdown
- select several pulls in the list to merge, clear or delete them at once from that menu:
  Ctrl+click adds or removes one, Shift+click adds a range, and *Select several* does it by plain
  clicks or taps. The last one selected is the current pull, the one the map adds to. In a
  session, each person has a selection of their own;
```

- [ ] **Step 6: Update the testing skill**

In `.claude/skills/testing/SKILL.md`:

- in the *Unit* row, add `` `pullSelection`, `` after `` `health`, ``;
- in the *End-to-end* row, after "a third browser importing the copied MDT string with the same pulls;" (the pull menu's scenario), add: "several pulls selected with Ctrl+click and Shift+click, merged for a second browser in the same session and for a third that imports the copied string; pulls selected by touch on a phone through *Select several*, cleared then deleted from a menu that stays inside the screen;"
- in the list of spec files under *The end-to-end suite*, add `` `e2e/pull-selection.spec.ts`, `` before `` `e2e/pulls.spec.ts` ``.

- [ ] **Step 7: Run everything**

Run, each in its own call, the last one in the background with its output in a file:

- `npm run typecheck`, expected exit 0;
- `npm test`, expected: every test passes and nothing else is printed;
- `npm run build`, expected exit 0 with no warning;
- `npm run test:e2e`, expected: every scenario passes.

- [ ] **Step 8: Commit**

Stage the five files by name. Message:

```
Prove the selection of several pulls in real browsers

By mouse beside a peer and into an MDT string, and by touch on a phone,
where Select several stands in for the keys. The two pull scenarios read
rows the same way, so they share how.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

## After the tasks

1. A whole-branch review, then one round of fixes.
2. Push `claude/multi-pull-select-104-d7b504` and open a pull request to `main` with `Part of #104` in its body, never `Closes #104`: the issue stays open for the drag on the map. The body lists the in-game steps for Damien: import the copied string after a merge of three pulls and a deletion of two, and expect the same pulls, the same mobs in each and no Lua error.
3. If `main` moved, merge it in. Never rebase or force-push.
4. Damien merges.
