# Merging two pulls by dragging a number on the map — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** drag a pull's number onto another pull on the map, with a mouse or a held finger, and the two become one pull.

**Architecture:** `pullDrag.ts` holds the arithmetic, pure: which number a press catches, and which pull a carried number aims at. `usePullDrag.ts` holds the gesture, from press to release, and holds the number by its pull's id. `DungeonMap` offers each press to that hook before its own pan, and draws what it says; the numbers themselves stay transparent to the pointer. `DungeonPage` decides when the gesture is offered, merges, and selects the merged pull.

**Tech Stack:** React 19, TypeScript, Y.js, Tailwind 4, Vitest 4 with Testing Library, Playwright.

**Spec:** `docs/plans/2026-12-15-merge-by-dragging-design.md`

## Global Constraints

- English for code, comments, test names and commit messages. An interface string is added to `src/lib/i18n/en.ts` and `fr.ts` together.
- The two labels are `Merge into pull {n}` and, in MDT's own words, `Fusionner avec le pull {n}`.
- Every code file starts with two `ABOUTME: ` comment lines. Comments describe the code as it is, never how it changed. Never remove an existing comment unless it has become false.
- TDD: write the test, watch it fail for the expected reason, then write the code.
- A pull's number never takes the pointer: its group keeps `pointer-events-none`.
- A mouse catches a number within 22 map pixels of its centre and after more than 4 px of travel. A finger catches one within the larger of 22 map pixels and 22 screen pixels, after 400 ms, and may stray up to 10 px meanwhile.
- Nothing is aimed at until the pointer has left the number's place.
- Only the dragged pull merges, through `actions.mergePull`. No pull action carries an undo origin.
- Nothing about the gesture is written to the document, to presence or to an MDT string.
- Out of bounds, since other branches edit them: `src/lib/mdt/useRouteDoc.ts`, `src/lib/mdt/textRuns.ts`, `src/components/map/TextLayer.tsx`, `NoteLayer.tsx` and `ObjectLayer.tsx`.
- No mocks: a peer in a test is a real `useRouteDoc` over the in-process channel. Room codes are unique across a test file.
- Test output stays pristine. Check with `npx vitest run --reporter=verbose <file>`: the default reporter hides the console output of passing tests.
- Shell, on this machine: prefix `node`, `npm` and `npx` with `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied. One action per Bash call, and no `cd` in a compound command.
- End-to-end runs use ports 8787 and 4173. If either is taken, another session is testing: wait and retry. Never stop a process you did not start.
- Git: stage files by name, never with `-u` or `-A`. `--no-verify`, `--no-hooks` and `--no-pre-commit-hook` are forbidden. Commit with `git commit -F <message file>`, the message file outside the repository. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File structure

| File | Responsibility | Task |
| --- | --- | --- |
| `src/components/map/pullDrag.ts` (create) | Which number a point catches, which pull it aims at | 1 |
| `src/components/map/pullDrag.test.ts` (create) | Its unit tests | 1 |
| `src/components/map/DungeonMap.tsx` (modify) | `PullShape.id`, then the gesture's events and drawing | 1, 2 |
| `src/routes/DungeonPage.tsx` (modify) | Gives each shape its pull's id, then offers the merge | 1, 3 |
| `src/components/map/usePullDrag.ts` (create) | The gesture | 2 |
| `src/components/map/PullNumber.tsx` (create) | A number on its disc | 2 |
| `src/components/map/CarriedPull.tsx` (create) | The number in hand, and its label | 2 |
| `src/components/map/DungeonMap.test.tsx` (modify) | The gesture on the map | 1, 2 |
| `src/index.css` (modify) | The closed-hand cursor | 2 |
| `src/lib/i18n/en.ts`, `fr.ts` (modify) | The label, then the help | 2, 3 |
| `src/routes/DungeonPage.test.tsx` (modify) | The page beside a real peer | 3 |
| `e2e/pull-drag.spec.ts` (create) | The gesture in a real browser | 4 |
| `README.md`, `.claude/skills/testing/SKILL.md` (modify) | Docs | 4 |

The code and the tests below were run together once before this plan was written, then taken out of the tree. The results each step expects are the ones seen then. Every passage is complete: copy it as it stands.

---

### Task 1: Which number is caught, which pull is aimed at

**Files:**
- Create: `src/components/map/pullDrag.ts`, `src/components/map/pullDrag.test.ts`
- Modify: `src/components/map/DungeonMap.tsx` (`PullShape`), `src/components/map/DungeonMap.test.tsx` (two shapes), `src/routes/DungeonPage.tsx` (`pullShapes`)

**Interfaces:**
- Consumes: `PULL_OUTLINE_PADDING`, `Point`, `convexHull`, `expandPolygon`, `toPixels` from `src/lib/geometry.ts`. A hull is convex and wound clockwise; a hull of one point is that point.
- Produces:
  - `PullShape.id: string`
  - `NUMBER_RADIUS = 22`
  - `numberAt(shapes: PullShape[], at: Point, reach?: number): PullShape | undefined`
  - `pullAimedAt(shapes: PullShape[], carried: PullShape, at: Point, reach?: number): PullShape | undefined`

- [ ] **Step 1: Give each shape its pull's id**

In `src/components/map/DungeonMap.tsx`, `PullShape` becomes:

```tsx
export interface PullShape {
  /** The pull's id in the route's document, which names it whatever a peer does to the list. */
  id: string
  index: number
  color: string
  hull: Point[]
  center: Point
  count: number
}
```

In `src/routes/DungeonPage.tsx`, in the `pullShapes` memo, the shape returned starts with its id:

```tsx
        {
          // A pull holding a mob is in the document, which gives each of its pulls an id.
          id: pull.id!,
          index,
```

In `src/components/map/DungeonMap.test.tsx`, the two shapes the tests build get one. In `describe('Route overlay', …)`, the constant starts with `id: 'third',` before `index: 2,`. In `'draws every marker after every blip and every pull number, so none of them can hide one'`, each mapped shape starts with `id: String(index),` before `index,`.

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 2: Write the failing tests**

Create `src/components/map/pullDrag.test.ts`:

```ts
// ABOUTME: Tests which pull number a press catches and which pull a carried number aims at.
// ABOUTME: The last block runs on real packs, outlined the way the route page outlines a pull.

import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from '../../lib/codex'
import { getLookup } from '../../lib/data'
import { convexHull, expandPolygon, PULL_OUTLINE_PADDING, toPixels, type Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'
import { NUMBER_RADIUS, numberAt, pullAimedAt } from './pullDrag'

/** A pull outlined by a square of side `2 * half` around its number. */
const square = (id: string, x: number, y: number, half: number): PullShape => ({
  id,
  index: 0,
  color: '#ff3eff',
  center: { x, y },
  count: 3,
  hull: [
    { x: x - half, y: y - half },
    { x: x + half, y: y - half },
    { x: x + half, y: y + half },
    { x: x - half, y: y + half },
  ],
})

/** A pull of one mob: its outline is the mob's own place. */
const alone = (id: string, x: number, y: number): PullShape => ({ ...square(id, x, y, 0), count: 1, hull: [{ x, y }] })

const idOf = (shape: PullShape | undefined) => shape?.id

describe('numberAt', () => {
  const pair = [square('a', 100, 100, 60), square('b', 130, 100, 60)]

  it('catches the number whose disc holds the point', () => {
    expect(idOf(numberAt(pair, { x: 100, y: 100 - NUMBER_RADIUS }))).toBe('a')
    expect(numberAt(pair, { x: 100, y: 100 - NUMBER_RADIUS - 1 })).toBeUndefined()
  })

  it('catches the nearest of two that both hold it', () => {
    expect(idOf(numberAt(pair, { x: 113, y: 100 }))).toBe('a')
    expect(idOf(numberAt(pair, { x: 117, y: 100 }))).toBe('b')
  })

  it('catches the one drawn over the other when neither is nearer', () => {
    expect(idOf(numberAt(pair, { x: 115, y: 100 }))).toBe('b')
  })

  it('reaches further for a finger', () => {
    expect(idOf(numberAt(pair, { x: 40, y: 100 }, 60))).toBe('a')
  })
})

describe('pullAimedAt', () => {
  const carried = square('carried', 100, 100, 60)

  it('aims at a number before the outline that holds it', () => {
    const around = square('around', 500, 500, 200)
    const within = square('within', 600, 500, 150)
    expect(idOf(pullAimedAt([carried, within, around], carried, { x: 500, y: 510 }))).toBe('around')
  })

  it('aims at the smaller of two outlines that hold the point, whichever is drawn last', () => {
    const large = square('large', 500, 500, 200)
    const small = square('small', 560, 500, 80)
    const at = { x: 600, y: 560 }
    expect(idOf(pullAimedAt([carried, large, small], carried, at))).toBe('small')
    expect(idOf(pullAimedAt([carried, small, large], carried, at))).toBe('small')
  })

  it('aims at nothing outside every outline', () => {
    expect(pullAimedAt([carried, square('b', 500, 500, 60)], carried, { x: 561, y: 500 })).toBeUndefined()
  })

  it('aims at a pull of one mob within the distance every outline keeps from its mobs', () => {
    const boss = alone('boss', 500, 500)
    expect(idOf(pullAimedAt([carried, boss], carried, { x: 500 + PULL_OUTLINE_PADDING, y: 500 }))).toBe('boss')
    expect(pullAimedAt([carried, boss], carried, { x: 501 + PULL_OUTLINE_PADDING, y: 500 })).toBeUndefined()
  })

  it('aims at a pull of several mobs that share one spot as at a pull of one', () => {
    const stacked = { ...alone('stacked', 500, 500), count: 2, hull: expandPolygon([{ x: 500, y: 500 }, { x: 500, y: 500 }], 40) }
    expect(idOf(pullAimedAt([carried, stacked], carried, { x: 530, y: 500 }))).toBe('stacked')
    expect(pullAimedAt([carried, stacked], carried, { x: 900, y: 900 })).toBeUndefined()
  })

  it('never aims at the pull it carries', () => {
    expect(pullAimedAt([carried], carried, { x: 140, y: 140 })).toBeUndefined()
  })

  it('aims at nothing until the number has left its place, even inside another outline', () => {
    const around = square('around', 130, 100, 200)
    expect(pullAimedAt([carried, around], carried, { x: 100 + NUMBER_RADIUS, y: 100 })).toBeUndefined()
    expect(idOf(pullAimedAt([carried, around], carried, { x: 101 + NUMBER_RADIUS, y: 100 }))).toBe('around')
    // A finger's reach is its own measure of having left it.
    expect(pullAimedAt([carried, around], carried, { x: 150, y: 150 }, 80)).toBeUndefined()
  })
})

describe('pullAimedAt, on real packs', () => {
  const SLUG = 'altar-of-fangs'
  beforeAll(() => loadDungeon(SLUG, 'en'))

  it('aims at a pack from every one of its mobs', () => {
    const { packs, cloneByKey } = getLookup(SLUG)!
    const pulls = [...packs.values()].map((pack): PullShape & { mobs: Point[] } => {
      const mobs = pack.members.map(({ enemyIdx, cloneIdx }) => {
        const { clone } = cloneByKey.get(`${enemyIdx}:${cloneIdx}`)!
        return toPixels(clone.x, clone.y)
      })
      return {
        id: String(pack.g),
        index: pack.g,
        color: '#ff3eff',
        hull: expandPolygon(convexHull(mobs), PULL_OUTLINE_PADDING),
        center: {
          x: mobs.reduce((sum, p) => sum + p.x, 0) / mobs.length,
          y: mobs.reduce((sum, p) => sum + p.y, 0) / mobs.length,
        },
        count: mobs.length,
        mobs,
      }
    })
    expect(pulls.length).toBeGreaterThan(20)
    const faraway = square('carried', -1000, -1000, 10)
    for (const pull of pulls) {
      for (const mob of pull.mobs) {
        expect(idOf(pullAimedAt([faraway, pull], faraway, mob))).toBe(pull.id)
      }
    }
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run --project app src/components/map/pullDrag.test.ts`
Expected: FAIL, `Failed to resolve import "./pullDrag"`.

- [ ] **Step 4: Write the arithmetic**

Create `src/components/map/pullDrag.ts`:

```ts
// ABOUTME: Which pull number a press on the map catches, and which pull a carried number aims at.
// ABOUTME: Pure, in map pixels: the gesture lives in usePullDrag.ts, the drawing in DungeonMap.tsx.

import { PULL_OUTLINE_PADDING, type Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'

/** The radius of the disc a pull's number is drawn on. */
export const NUMBER_RADIUS = 22

/** The number a press at `at` catches: the nearest one within `reach`. */
export function numberAt(shapes: PullShape[], at: Point, reach: number = NUMBER_RADIUS): PullShape | undefined {
  let nearest: PullShape | undefined
  let closest = reach
  for (const shape of shapes) {
    const distance = Math.hypot(at.x - shape.center.x, at.y - shape.center.y)
    // At the same distance the later one wins: it is drawn over the other.
    if (distance > closest) continue
    nearest = shape
    closest = distance
  }
  return nearest
}

/** The area a polygon encloses, by the shoelace formula. */
const areaOf = (polygon: Point[]) =>
  Math.abs(
    polygon.reduce((sum, a, i) => {
      const b = polygon[(i + 1) % polygon.length]
      return sum + a.x * b.y - b.x * a.y
    }, 0),
  ) / 2

/**
 * The area of the outline holding `at`, or null when `at` lies outside it.
 *
 * Mobs that all stand on one spot have no outline: `expandPolygon` leaves the spot as it is. It is held
 * within the distance every other outline keeps from its mobs.
 */
function areaHolding({ hull }: PullShape, at: Point): number | null {
  const area = areaOf(hull)
  if (area === 0) {
    const distance = Math.hypot(at.x - hull[0].x, at.y - hull[0].y)
    return distance <= PULL_OUTLINE_PADDING ? Math.PI * PULL_OUTLINE_PADDING ** 2 : null
  }
  // Convex and wound clockwise, as `convexHull` returns it: a point inside is on the same side of every edge.
  const inside = hull.every((a, i) => {
    const b = hull[(i + 1) % hull.length]
    return (b.x - a.x) * (at.y - a.y) - (b.y - a.y) * (at.x - a.x) >= 0
  })
  return inside ? area : null
}

/**
 * The pull that `carried`'s number aims at from `at`: the number whose disc holds that point, or else the
 * smallest outline holding it, as MDT picks one (`Modules/PullLabels.lua:437-460`).
 *
 * Within `reach` of the place the number was caught at, it aims at nothing. MDT has no such rule, but a number
 * can sit inside another pull's outline from the start, where a tremble would be enough to merge the two.
 */
export function pullAimedAt(
  shapes: PullShape[],
  carried: PullShape,
  at: Point,
  reach: number = NUMBER_RADIUS,
): PullShape | undefined {
  if (numberAt([carried], at, reach)) return undefined
  const others = shapes.filter((shape) => shape !== carried)
  const number = numberAt(others, at)
  if (number) return number

  let smallest: PullShape | undefined
  let least = Infinity
  for (const shape of others) {
    const area = areaHolding(shape, at)
    if (area === null || area >= least) continue
    smallest = shape
    least = area
  }
  return smallest
}
```

- [ ] **Step 5: Run them to see them pass**

Run: `npx vitest run --project app src/components/map/pullDrag.test.ts src/components/map/DungeonMap.test.tsx`
Expected: PASS, 12 tests in `pullDrag.test.ts`.

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/components/map/pullDrag.ts src/components/map/pullDrag.test.ts src/components/map/DungeonMap.tsx src/components/map/DungeonMap.test.tsx src/routes/DungeonPage.tsx
git commit -F <message file>
```

Message:

```
Work out which pull number a press catches and which pull it aims at

The numbers let the pointer through to the mobs beneath, so the map compares
a press with their places instead. A number can start inside another pull's
outline: nothing is aimed at until the pointer has left its place.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 2: The gesture on the map

**Files:**
- Create: `src/components/map/usePullDrag.ts`, `src/components/map/PullNumber.tsx`, `src/components/map/CarriedPull.tsx`
- Modify: `src/components/map/DungeonMap.tsx`, `src/index.css:56`, `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/components/map/DungeonMap.test.tsx`

**Interfaces:**
- Consumes: Task 1's `numberAt`, `pullAimedAt`, `NUMBER_RADIUS` and `PullShape.id`; `toMapPoint` and `Transform` from `viewport.ts`.
- Produces:
  - the `DungeonMap` prop `onMergePull?: (from: number, into: number) => void`, both positions in the route's list; without it no number can be caught
  - `HOLD_MS`, exported from `usePullDrag.ts`
  - in the page: `data-pull-number="<position>"` on each number's group, `data-aimed="true"` on the one aimed at, and `data-testid="carried-pull"` on the number in hand, whose one `div` is its label

- [ ] **Step 1: Write the failing tests**

In `src/components/map/DungeonMap.test.tsx`, import `toPixels` beside `Point`, and the hold's length after `DungeonMap`:

```tsx
import { toPixels, type Point } from '../../lib/geometry'
```

```tsx
import { HOLD_MS } from './usePullDrag'
```

Insert before `describe('Reporting the pointer', () => {`:

```tsx
describe('Dragging a pull’s number', () => {
  const square = (index: number, { x, y }: Point, half: number): PullShape => ({
    id: `pull-${index}`,
    index,
    color: '#ff3eff',
    center: { x, y },
    count: 3,
    hull: [
      { x: x - half, y: y - half },
      { x: x + half, y: y - half },
      { x: x + half, y: y + half },
      { x: x - half, y: y + half },
    ],
  })
  /** Pull 1's number sits right on the first mob, as most numbers sit on one. */
  const MOB = toPixels(firstClone.x, firstClone.y)
  const OTHER = { x: 900, y: 600 }
  const THIRD = { x: 1500, y: 600 }
  const EMPTY = { x: 900, y: 1200 }
  const pulls = [square(0, MOB, 60), square(1, OTHER, 100), square(2, THIRD, 100)]

  const mouse = { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1 }
  const finger = { ...mouse, pointerId: 5, pointerType: 'touch' }

  /**
   * The map laid out at its own size, so a pixel on screen is a pixel of the map, and what it was told.
   * Every press lands on the first mob's blip, as a browser's would: the number lets it through.
   */
  function mountPulls(over: Partial<React.ComponentProps<typeof DungeonMap>> = {}) {
    const merges: number[][] = []
    const clicks: CloneRef[] = []
    const props = {
      slug: SLUG,
      lookup,
      pullShapes: pulls,
      onMergePull: (from: number, into: number) => void merges.push([from, into]),
      onCloneClick: (ref: CloneRef) => void clicks.push(ref),
      ...over,
    }
    const { container, rerender } = renderEn(<DungeonMap {...props} />)
    const surface = container.querySelector<HTMLElement>('.map-surface')!
    const fitAt = (scale: number) => {
      Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 1920 * scale })
      Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1280 * scale })
      fireEvent.click(screen.getByTitle('Fit'))
    }
    fitAt(1)
    const blip = container.querySelector(`[data-clone="${firstKey}"]`)!
    const canvas = container.querySelector<HTMLElement>('[data-map-canvas]')!
    const at = ({ x, y }: Point) => ({ clientX: x, clientY: y })
    return {
      container,
      merges,
      clicks,
      surface,
      blip,
      /** Lays the map out at `scale`, all of it in view. */
      fitAt,
      /** Where the map is panned and zoomed to. */
      view: () => canvas.style.transform,
      show: (pullShapes: PullShape[], next: typeof over = {}) =>
        rerender(<DungeonMap {...props} {...next} pullShapes={pullShapes} />),
      press: (pointer = mouse, where: Point = MOB) => fireEvent.pointerDown(blip, { ...pointer, ...at(where) }),
      move: (where: Point, pointer = mouse) => fireEvent.pointerMove(surface, { ...pointer, ...at(where) }),
      release: (where: Point, pointer = mouse) =>
        fireEvent.pointerUp(surface, { ...pointer, buttons: 0, ...at(where) }),
    }
  }

  /** What the number in the reader's hand says, null when there is none. */
  const label = () => screen.queryByTestId('carried-pull')?.querySelector('div')?.textContent ?? null
  const outline = (container: HTMLElement, index: number) => container.querySelector(`[data-pull="${index}"] path`)!
  const lit = (container: HTMLElement) =>
    pulls.map(({ index }) => index).filter((i) => outline(container, i).getAttribute('stroke-width') === '6')
  const aimed = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-aimed]')].map((g) => Number(g.getAttribute('data-pull-number')))

  describe('with a mouse', () => {
    it('lets a plain click through to the mob beneath', () => {
      const { press, release, blip, clicks, merges } = mountPulls()
      press()
      release(MOB)
      fireEvent.click(blip)
      expect(clicks).toHaveLength(1)
      expect(merges).toEqual([])
      expect(captured).toEqual([])
    })

    it('merges into the pull whose number it is dropped on, and leaves the map where it was', () => {
      const { press, move, release, view, merges, container } = mountPulls()
      const before = view()
      press()
      move({ x: MOB.x + 3, y: MOB.y })
      expect(label()).toBeNull()
      move(EMPTY)
      expect(label()).toBe('Pull 1')
      expect(captured).toEqual([1])
      expect(lit(container)).toEqual([0])
      move(OTHER)
      expect(label()).toBe('Merge into pull 2')
      expect(lit(container)).toEqual([0, 1])
      expect(aimed(container)).toEqual([1])

      release(OTHER)
      expect(merges).toEqual([[0, 1]])
      expect(view()).toBe(before)
      expect(label()).toBeNull()
      expect(lit(container)).toEqual([])
      expect(aimed(container)).toEqual([])
    })

    it('merges into the pull whose outline it is dropped in', () => {
      const { press, move, release, merges } = mountPulls()
      press()
      move({ x: THIRD.x + 90, y: THIRD.y + 90 })
      release({ x: THIRD.x + 90, y: THIRD.y + 90 })
      expect(merges).toEqual([[0, 2]])
    })

    it('draws the number under the pointer, and leaves a faded one in its place', () => {
      const { press, move, container } = mountPulls()
      const place = () => container.querySelector('[data-map-canvas] [data-pull-number="0"]')!
      expect(place().getAttribute('opacity')).toBeNull()
      press()
      move(EMPTY)
      expect(place().getAttribute('opacity')).toBe('0.35')
      const inHand = screen.getByTestId('carried-pull').querySelector('svg')!
      const side = Number(inHand.getAttribute('width'))
      expect(parseFloat(inHand.style.left) + side / 2).toBeCloseTo(EMPTY.x)
      expect(parseFloat(inHand.style.top) + side / 2).toBeCloseTo(EMPTY.y)
      expect(inHand.textContent).toBe('1')
    })

    it('says it in French', () => {
      const { container } = renderFr(
        <DungeonMap slug={SLUG} lookup={lookup} pullShapes={pulls} onMergePull={() => {}} />,
      )
      const surface = container.querySelector<HTMLElement>('.map-surface')!
      Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 1920 })
      Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1280 })
      fireEvent.click(screen.getByTitle('Recadrer'))
      const canvas = container.querySelector('[data-map-canvas]')!
      fireEvent.pointerDown(canvas, { ...mouse, clientX: MOB.x, clientY: MOB.y })
      fireEvent.pointerMove(surface, { ...mouse, clientX: OTHER.x, clientY: OTHER.y })
      expect(label()).toBe('Fusionner avec le pull 2')
    })

    const { pointerId } = mouse
    type Mounted = ReturnType<typeof mountPulls>
    it.each<[string, (map: Mounted) => void]>([
      ['a drop on no pull', ({ move, release }) => (move(EMPTY), release(EMPTY))],
      ['a drop back on its place', ({ move, release }) => (move(OTHER), move(MOB), release(MOB))],
      ['a drop off the map', ({ move, release }) => (move({ x: -5, y: 600 }), release({ x: -5, y: 600 }))],
      ['Escape', ({ move, release }) => (move(OTHER), fireEvent.keyDown(document.body, { key: 'Escape' }), release(OTHER))],
      ['a pointer the browser takes back', ({ surface }) => fireEvent.pointerCancel(surface, { pointerId })],
      ['a release the map never saw', ({ move, release }) => (move(OTHER, { ...mouse, buttons: 0 }), release(OTHER))],
      ['the pull going away', ({ show, release }) => (show(pulls.slice(1)), release(OTHER))],
      ['the target going away', ({ show, release }) => (show([pulls[0], pulls[2]]), release(OTHER))],
      ['a tool picked', ({ show, release }) => (show(pulls, { onMergePull: undefined }), show(pulls), release(OTHER))],
    ])('merges nothing after %s', (_, callOff) => {
      const map = mountPulls()
      map.press()
      map.move(OTHER)
      expect(label()).toBe('Merge into pull 2')
      callOff(map)
      expect(map.merges).toEqual([])
      expect(label()).toBeNull()
    })

    it('aims at nothing off the map, even where a pull’s outline goes on', () => {
      const edge = square(1, { x: 1900, y: 600 }, 100)
      const { press, move, release, merges } = mountPulls({ pullShapes: [pulls[0], edge] })
      press()
      move({ x: 1910, y: 660 })
      expect(label()).toBe('Merge into pull 2')
      move({ x: 1930, y: 660 })
      expect(label()).toBe('Pull 1')
      release({ x: 1930, y: 660 })
      expect(merges).toEqual([])
    })

    it('drops the click that ends a drag called off, and hears the next one', () => {
      const { press, move, release, blip, clicks } = mountPulls()
      press()
      move(OTHER)
      fireEvent.keyDown(document.body, { key: 'Escape' })
      // The hand is still down: it carries nothing, and pans nothing.
      move(THIRD)
      expect(label()).toBeNull()
      release(MOB)
      fireEvent.click(blip)
      expect(clicks).toEqual([])

      press()
      release(MOB)
      fireEvent.click(blip)
      expect(clicks).toHaveLength(1)
    })

    it('moves its aim with the map when the wheel zooms under a still hand', () => {
      const { press, move, release, surface, merges } = mountPulls()
      press()
      // Just right of pull 2's outline. Zooming in on the map's left edge spreads that outline under the pointer.
      const beside = { x: OTHER.x + 104, y: OTHER.y }
      move(beside)
      expect(label()).toBe('Pull 1')
      fireEvent.wheel(surface, { deltaY: -100, clientX: 0, clientY: OTHER.y })
      expect(label()).toBe('Merge into pull 2')
      release(beside)
      expect(merges).toEqual([[0, 1]])
    })

    it('catches a number by its disc alone, however far the map is zoomed out', () => {
      const { press, move, release, fitAt } = mountPulls()
      fitAt(0.5)
      press(mouse, { x: OTHER.x / 2 + 12, y: OTHER.y / 2 })
      move({ x: THIRD.x / 2, y: THIRD.y / 2 })
      expect(label()).toBeNull()
      release({ x: THIRD.x / 2, y: THIRD.y / 2 })

      // The map panned: it goes back where it was for the second press.
      fitAt(0.5)
      press(mouse, { x: OTHER.x / 2 + 10, y: OTHER.y / 2 })
      move({ x: THIRD.x / 2, y: THIRD.y / 2 })
      expect(label()).toBe('Merge into pull 3')
    })

    it('starts afresh at the next press when it never heard the last release', () => {
      const { press, move, release, merges } = mountPulls()
      press()
      move(OTHER)
      press(mouse, EMPTY)
      expect(label()).toBeNull()
      release(OTHER)
      expect(merges).toEqual([])
    })

    it('leaves the press of a button lying over a number to that button', () => {
      const { move, view, surface } = mountPulls()
      const before = view()
      fireEvent.pointerDown(screen.getByTitle('Fit'), { ...mouse, clientX: MOB.x, clientY: MOB.y })
      move(OTHER)
      expect(label()).toBeNull()
      // It pans, as a press on a button that travels does today.
      expect(view()).not.toBe(before)
      fireEvent.pointerUp(surface, { ...mouse, buttons: 0 })
    })

    it('pans from a number, as from anywhere, when nothing can be merged', () => {
      const { press, move, view } = mountPulls({ onMergePull: undefined })
      const before = view()
      press()
      move(OTHER)
      expect(label()).toBeNull()
      expect(view()).not.toBe(before)
    })
  })

  describe('with a finger', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

    it('pans when it moves before the hold is over, and no number is caught later', () => {
      const { press, move, release, view, merges } = mountPulls()
      const before = view()
      press(finger)
      wait(HOLD_MS - 1)
      move({ x: MOB.x + 40, y: MOB.y }, finger)
      expect(view()).not.toBe(before)
      wait(HOLD_MS)
      expect(label()).toBeNull()
      move(OTHER, finger)
      release(OTHER, finger)
      expect(merges).toEqual([])
    })

    it('merges once held, though it trembled while it waited', () => {
      const { press, move, release, view, merges } = mountPulls()
      const before = view()
      press(finger)
      move({ x: MOB.x + 7, y: MOB.y + 6 }, finger)
      expect(view()).toBe(before)
      wait(HOLD_MS)
      expect(label()).toBe('Pull 1')
      expect(captured).toEqual([finger.pointerId])
      move(OTHER, finger)
      expect(label()).toBe('Merge into pull 2')
      release(OTHER, finger)
      expect(merges).toEqual([[0, 1]])
      expect(view()).toBe(before)
    })

    it('touches no mob when it lifts where it held, and does when it only taps', () => {
      const { press, release, blip, clicks, merges } = mountPulls()
      press(finger)
      wait(HOLD_MS)
      release(MOB, finger)
      fireEvent.click(blip)
      expect(clicks).toEqual([])
      expect(merges).toEqual([])

      press(finger)
      wait(HOLD_MS - 1)
      release(MOB, finger)
      fireEvent.click(blip)
      expect(clicks).toHaveLength(1)
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('catches a number from further away than a mouse, and nothing from further still', () => {
      const { press, release, fitAt } = mountPulls()
      // At half size the disc is 11 px on screen, and a finger catches it from 22.
      fitAt(0.5)
      const near = { x: OTHER.x / 2 + 21, y: OTHER.y / 2 }
      press(finger, near)
      wait(HOLD_MS)
      expect(label()).toBe('Pull 2')
      release(near, finger)

      press(finger, { x: near.x + 2, y: near.y })
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('leaves a button its click, after a number was carried and no click came of it', () => {
      const { press, move, release, view } = mountPulls()
      press(finger)
      wait(HOLD_MS)
      move(OTHER, finger)
      release(OTHER, finger)
      const before = view()
      // From the keyboard: no press comes first.
      fireEvent.click(screen.getByTitle('Zoom in'))
      expect(view()).not.toBe(before)
    })

    it('calls it off at a second finger, and stays still until both are up', () => {
      const { press, move, release, view, merges } = mountPulls()
      const before = view()
      const second = { ...finger, pointerId: 6, isPrimary: false }
      press(finger)
      wait(HOLD_MS)
      move(OTHER, finger)
      press(second, THIRD)
      expect(label()).toBeNull()
      move(EMPTY, second)
      move(EMPTY, finger)
      expect(view()).toBe(before)
      release(EMPTY, second)
      release(OTHER, finger)
      expect(merges).toEqual([])
    })

    it('ends the wait at a second finger', () => {
      const { press } = mountPulls()
      press(finger)
      press({ ...finger, pointerId: 6, isPrimary: false }, EMPTY)
      wait(HOLD_MS)
      expect(label()).toBeNull()
    })

    it('keeps the context menu of a held finger from the mob beneath, and no other', () => {
      const menus: CloneRef[] = []
      const { press, release, blip } = mountPulls({ onCloneContextMenu: (ref) => menus.push(ref) })
      press(finger)
      // A phone may ask for the menu before or after the number is caught.
      expect(fireEvent.contextMenu(blip)).toBe(false)
      wait(HOLD_MS)
      expect(fireEvent.contextMenu(blip)).toBe(false)
      release(MOB, finger)
      expect(menus).toEqual([])

      fireEvent.pointerDown(blip, { ...mouse, button: 2, buttons: 2, clientX: MOB.x, clientY: MOB.y })
      fireEvent.contextMenu(blip)
      expect(menus).toHaveLength(1)
    })

    it('waits for nothing once the map is gone', () => {
      const { press } = mountPulls()
      press(finger)
      cleanup()
      wait(HOLD_MS)
      expect(captured).toEqual([])
    })
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/components/map/DungeonMap.test.tsx`
Expected: FAIL, `Failed to resolve import "./usePullDrag"`.

- [ ] **Step 3: Write the gesture**

Create `src/components/map/usePullDrag.ts`:

```ts
// ABOUTME: The gesture that carries a pull's number over the map: a press, travel or a hold, then a release.
// ABOUTME: Says which number is carried and which pull it aims at; DungeonMap offers it each press before its own pan.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'
import { NUMBER_RADIUS, numberAt, pullAimedAt } from './pullDrag'
import { toMapPoint, type Transform } from './viewport'

/** How far a mouse travels before it carries the number, in screen pixels: `DungeonMap`'s own pan threshold. */
const MOUSE_SLOP = 4

/** How far a finger may stray and still be holding the number: no finger rests within a mouse's 4 px. */
const FINGER_SLOP = 10

/** How long a finger holds a number before it carries it. The map's pan shares that finger. */
export const HOLD_MS = 400

/** How near a number's centre a finger catches it, in screen pixels: zoomed out, its disc is 9 px wide. */
const FINGER_REACH = 22

export interface CarriedNumber {
  shape: PullShape
  /** Where the pointer holds it, in pixels of the map's container. */
  at: Point
  /** The pull a release would merge it into. */
  into: PullShape | undefined
}

export interface PullDrag {
  carried: CarriedNumber | null
  /** Each of these answers whether the event is this gesture's own, which the map then leaves alone. */
  press(e: ReactPointerEvent<HTMLElement>): boolean
  move(e: ReactPointerEvent<HTMLElement>): boolean
  release(e: ReactPointerEvent<HTMLElement>): void
  /** The browser took the pointer back: nothing merges. */
  cancel(e: ReactPointerEvent<HTMLElement>): void
  /** Whether a click on the map is the one a carried number's release fired, which nothing must hear. */
  swallowsClick(): boolean
  /** Whether a context menu asked of the map comes from a finger, or a button, still on a number. */
  swallowsMenu(): boolean
}

interface Gesture {
  id: string
  pointerId: number
  finger: boolean
  /** The map's container, which the pointer is captured by once the number is carried. */
  container: HTMLElement
  /** Where the press landed, and where the pointer is now, in pixels of the container. */
  from: Point
  at: Point
  /** `over` once it ended under a hand still down, which then does nothing until it lifts. */
  phase: 'waiting' | 'carrying' | 'over'
  hold?: ReturnType<typeof setTimeout>
}

/**
 * Carries a pull's number from its place to another pull, and calls `onMerge` with both when it is let go there.
 *
 * The numbers never take the pointer themselves: they sit on the mobs, which would stop answering it. A press is
 * compared with their places instead, so a hover or a plain click goes on to whatever lies beneath.
 *
 * The number is held by its pull's id, and the pull it aims at is worked out at each render from the pulls then on
 * screen. A release therefore merges the two pulls the reader last saw lit, whatever a peer did to the list. The
 * pointer is kept in screen pixels, so a zoom under a still hand moves the aim with the map.
 *
 * Without `onMerge` no number can be caught, and one being carried is let go.
 */
export function usePullDrag(
  shapes: PullShape[],
  transform: Transform,
  onMerge: ((from: PullShape, into: PullShape) => void) | undefined,
): PullDrag {
  const gesture = useRef<Gesture | null>(null)
  /** A number was carried since the last press, so the click its release may fire is not one. */
  const wasCarried = useRef(false)
  const [held, setHeld] = useState<{ id: string; at: Point; finger: boolean; onMap: boolean } | null>(null)

  const reachOf = (finger: boolean) =>
    finger ? Math.max(NUMBER_RADIUS, FINGER_REACH / transform.scale) : NUMBER_RADIUS

  const shape = held && onMerge ? shapes.find(({ id }) => id === held.id) : undefined
  const carried: CarriedNumber | null =
    held && shape
      ? {
          shape,
          at: held.at,
          // Off the map there is nothing to aim at, though an outline may well go on behind the panels.
          into: held.onMap
            ? pullAimedAt(shapes, shape, toMapPoint(transform, held.at), reachOf(held.finger))
            : undefined,
        }
      : null

  const show = ({ id, at, finger, container }: Gesture) =>
    setHeld({
      id,
      at,
      finger,
      onMap: at.x >= 0 && at.y >= 0 && at.x <= container.clientWidth && at.y <= container.clientHeight,
    })

  /** Puts the number back. The hand that carried it may still be down. */
  const letGo = () => {
    if (gesture.current) gesture.current.phase = 'over'
    setHeld(null)
  }

  const forget = () => {
    clearTimeout(gesture.current?.hold)
    gesture.current = null
    setHeld(null)
  }

  const lift = (g: Gesture) => {
    g.phase = 'carrying'
    wasCarried.current = true
    // From here on the pointer is the map's, wherever it goes. A finger's was captured by the blip it landed
    // on, which a peer's edit can take off the page.
    g.container.setPointerCapture(g.pointerId)
    show(g)
  }

  // The pull went away, or the map stopped offering the gesture, with a hand still down.
  const orphaned = held !== null && carried === null
  useEffect(() => {
    if (orphaned) letGo()
  }, [orphaned])

  const carrying = carried !== null
  useEffect(() => {
    if (!carrying) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') letGo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [carrying])

  useEffect(() => () => clearTimeout(gesture.current?.hold), [])

  const pointIn = (e: ReactPointerEvent<HTMLElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  return {
    carried,
    press: (e) => {
      if (!e.isPrimary) {
        // A second finger. While a number is carried it calls the gesture off; before that, it ends the wait.
        if (!gesture.current || gesture.current.phase === 'waiting') {
          forget()
          return false
        }
        letGo()
        return true
      }
      // A first press always starts afresh, in case the release of the last one was never seen.
      forget()
      wasCarried.current = false
      if (!onMerge || e.button !== 0) return false
      // A note's pin, a button and the legend lie over the map, and their press is theirs.
      if (!(e.target as Element).closest('[data-map-canvas]')) return false

      const finger = e.pointerType === 'touch'
      const at = pointIn(e)
      const caught = numberAt(shapes, toMapPoint(transform, at), reachOf(finger))
      if (!caught) return false
      const next: Gesture = {
        id: caught.id,
        pointerId: e.pointerId,
        finger,
        container: e.currentTarget,
        from: at,
        at,
        phase: 'waiting',
      }
      if (finger) next.hold = setTimeout(() => lift(next), HOLD_MS)
      gesture.current = next
      // A finger may still turn out to pan: the map keeps its press until the hold is over.
      return !finger
    },
    move: (e) => {
      const g = gesture.current
      if (!g) return false
      if (g.pointerId !== e.pointerId) return g.phase !== 'waiting'
      if ((e.buttons & 1) === 0) {
        // The primary button is up, so the release went unseen: nothing merges.
        forget()
        return true
      }
      if (g.phase === 'over') return true
      g.at = pointIn(e)
      if (g.phase === 'waiting') {
        const travel = Math.hypot(g.at.x - g.from.x, g.at.y - g.from.y)
        if (travel <= (g.finger ? FINGER_SLOP : MOUSE_SLOP)) return true
        if (g.finger) {
          forget()
          return false
        }
        lift(g)
        return true
      }
      show(g)
      return true
    },
    release: (e) => {
      if (gesture.current?.pointerId !== e.pointerId) return
      forget()
      if (carried?.into) onMerge?.(carried.shape, carried.into)
    },
    cancel: (e) => {
      if (gesture.current?.pointerId === e.pointerId) forget()
    },
    swallowsClick: () => {
      const swallow = wasCarried.current
      wasCarried.current = false
      return swallow
    },
    swallowsMenu: () => gesture.current !== null || wasCarried.current,
  }
}
```

- [ ] **Step 4: Write what it draws**

Create `src/components/map/PullNumber.tsx`:

```tsx
// ABOUTME: A pull's number on its disc, as the map draws it on the pull's mobs and under the pointer carrying it.
// ABOUTME: Never takes the pointer: it sits on the mobs, which would stop answering it.

import type { Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'
import { NUMBER_RADIUS } from './pullDrag'

interface Props {
  shape: PullShape
  /** The disc's centre, in the units of the SVG it is drawn in. */
  at: Point
  /** The place of a number being carried. */
  faded?: boolean
  /** The pull a number being carried would merge into. */
  aimed?: boolean
}

export default function PullNumber({ shape, at: { x, y }, faded = false, aimed = false }: Props) {
  return (
    <g
      className="pointer-events-none"
      data-pull-number={shape.index}
      data-aimed={aimed ? 'true' : undefined}
      opacity={faded ? 0.35 : undefined}
    >
      <circle
        cx={x}
        cy={y}
        r={NUMBER_RADIUS}
        fill="#0b0d12"
        fillOpacity={0.85}
        stroke={aimed ? '#e0b552' : shape.color}
        strokeWidth={aimed ? 7 : 3}
      />
      <text
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={24}
        fontWeight={700}
        fill={shape.color}
      >
        {shape.index + 1}
      </text>
    </g>
  )
}
```

Create `src/components/map/CarriedPull.tsx`:

```tsx
// ABOUTME: The pull number in the reader's hand, over everything on the map, with a label saying what a release does.
// ABOUTME: Drawn in pixels of the map's container, at the map's scale, and transparent to the pointer.

import { useI18n } from '../../lib/i18n/context'
import { NUMBER_RADIUS } from './pullDrag'
import PullNumber from './PullNumber'
import type { CarriedNumber } from './usePullDrag'

/** Half the side of the square the number is drawn in: its disc and the ring around it. */
const HALF = NUMBER_RADIUS + 2

/** How far above the pointer the label sits, in screen pixels: clear of a fingertip. */
const LABEL_GAP = 44

export default function CarriedPull({ carried, scale }: { carried: CarriedNumber; scale: number }) {
  const { t } = useI18n()
  const { shape, at, into } = carried
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="carried-pull">
      <svg
        viewBox={`${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}`}
        width={2 * HALF * scale}
        height={2 * HALF * scale}
        className="absolute"
        style={{ left: at.x - HALF * scale, top: at.y - HALF * scale }}
      >
        <PullNumber shape={shape} at={{ x: 0, y: 0 }} />
      </svg>
      {/* Kept inside the map at its edges, where half of it would otherwise be cut. */}
      <div
        className="absolute -translate-x-1/2 -translate-y-full rounded border border-ink-700 bg-ink-900/95 px-2 py-1 text-xs whitespace-nowrap text-ink-100 shadow-lg"
        style={{ left: `clamp(6rem, ${at.x}px, calc(100% - 6rem))`, top: `max(2rem, ${at.y - LABEL_GAP}px)` }}
      >
        {into ? t('route.mergeInto', { n: into.index + 1 }) : t('mob.pull', { n: shape.index + 1 })}
      </div>
    </div>
  )
}
```

Add the label after `'route.merge'`, in `src/lib/i18n/en.ts` then `src/lib/i18n/fr.ts`:

```ts
  'route.mergeInto': 'Merge into pull {n}',
```

```ts
  'route.mergeInto': 'Fusionner avec le pull {n}',
```

- [ ] **Step 5: Wire it into the map**

Apply to `src/components/map/DungeonMap.tsx` and `src/index.css`:

```diff
--- a/src/components/map/DungeonMap.tsx
+++ b/src/components/map/DungeonMap.tsx
@@ -20,12 +20,15 @@ import type { Markers } from '../../lib/mdt/markers'
 import MobStats from '../codex/MobStats'
 import MapImage from '../MapImage'
 import DrawSurface from './DrawSurface'
+import CarriedPull from './CarriedPull'
 import MarkerGlyph from './MarkerGlyph'
 import NoteLayer from './NoteLayer'
 import ObjectLayer from './ObjectLayer'
 import PeerCursors from './PeerCursors'
 import PoiLayer, { PoiTooltip } from './PoiLayer'
+import PullNumber from './PullNumber'
 import TextLayer from './TextLayer'
+import { usePullDrag } from './usePullDrag'
 import {
   BUTTON_STEP,
   WHEEL_STEP,
@@ -85,6 +90,8 @@ export interface MapFocus {
   token: string
 }
 
+const NO_PULLS: PullShape[] = []
+
 interface Props {
   slug: string
   lookup: DungeonLookup
@@ -100,6 +107,8 @@ interface Props {
   /** Right-click on a mob. The map neither freezes nor knows what freezing means. */
   onCloneContextMenu?: (ref: CloneRef) => void
   onPullClick?: (index: number) => void
+  /** A pull's number was dragged onto another pull. Supplied only while one can be: Route mode, no tool. */
+  onMergePull?: (from: number, into: number) => void
   showPackOutlines?: boolean
   onCursorMove?: (p: Point | null) => void
   cursors?: Peer[]
@@ -140,6 +149,7 @@ export default function DungeonMap({
   onHoverClone,
   onCloneContextMenu,
   onPullClick,
+  onMergePull,
   showPackOutlines = true,
   onCursorMove,
   cursors,
@@ -206,6 +216,14 @@ export default function DungeonMap({
   )
 
   const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null)
+  const pullDrag = usePullDrag(
+    pullShapes ?? NO_PULLS,
+    transform,
+    onMergePull && ((from, into) => onMergePull(from.index, into.index)),
+  )
+  const { carried } = pullDrag
+  const isLit = (shape: PullShape) =>
+    hoveredPull === shape.index || shape === carried?.shape || shape === carried?.into
 
   /**
    * Read through a ref rather than closed over, so `fit` keeps one identity for the life of the
@@ -267,13 +285,14 @@ export default function DungeonMap({
     return () => el.removeEventListener('wheel', onWheel)
   }, [])
 
-  const onPointerDown = (e: React.PointerEvent) => {
+  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
+    if (pullDrag.press(e)) return
     if (e.button !== 0) return
     drag.current = { x: e.clientX, y: e.clientY, tx: transform.tx, ty: transform.ty, moved: false }
     setPanning(true)
   }
 
-  const onPointerMove = (e: React.PointerEvent) => {
+  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
     // `getBoundingClientRect` forces the browser to flush layout — worth skipping on this,
     // the hottest path there is, when nobody has asked for the cursor at all.
     if (onCursorMove) {
@@ -281,6 +300,7 @@ export default function DungeonMap({
       onCursorMove(toMapPoint(transform, { x: e.clientX - rect.left, y: e.clientY - rect.top }))
     }
 
+    if (pullDrag.move(e)) return
     const d = drag.current
     if (!d) return
     const dx = e.clientX - d.x
@@ -302,7 +322,13 @@ export default function DungeonMap({
     setPanning(false)
   }
 
-  const onPointerCancel = (e: React.PointerEvent) => {
+  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
+    pullDrag.release(e)
+    endDrag(e)
+  }
+
+  const onPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
+    pullDrag.cancel(e)
     endDrag(e)
     // A cancelled gesture (a touch interrupted by the browser, say) fires no `pointerleave`:
     // without this, a peer keeps seeing a parked arrow until the pointer happens to cross the
@@ -310,6 +336,10 @@ export default function DungeonMap({
     onCursorMove?.(null)
   }
 
+  /** Whether an event landed on the map itself, and not on a button, a note or the legend over it. */
+  const onMapItself = (e: React.SyntheticEvent) =>
+    e.target === e.currentTarget || (e.target as Element).closest('[data-map-canvas]') !== null
+
   const handleCloneClick = (ref: CloneRef, e: React.MouseEvent) => {
     e.stopPropagation()
     onCloneClick?.(ref, e.ctrlKey || e.metaKey)
@@ -341,12 +371,22 @@ export default function DungeonMap({
       ref={containerRef}
       className="map-surface relative h-full w-full overflow-hidden bg-ink-950"
       data-panning={panning}
+      data-carrying={carried !== null}
       data-map-viewport
       onPointerDown={onPointerDown}
       onPointerMove={onPointerMove}
-      onPointerUp={endDrag}
+      onPointerUp={onPointerUp}
       onPointerCancel={onPointerCancel}
       onPointerLeave={() => onCursorMove?.(null)}
+      onClickCapture={(e) => {
+        if (onMapItself(e) && pullDrag.swallowsClick()) e.stopPropagation()
+      }}
+      onContextMenuCapture={(e) => {
+        // A phone asks for one under a finger held still, which is how a number is caught there.
+        if (!onMapItself(e) || !pullDrag.swallowsMenu()) return
+        e.preventDefault()
+        e.stopPropagation()
+      }}
     >
       <div
         className="absolute top-0 left-0 origin-top-left"
@@ -404,9 +444,9 @@ export default function DungeonMap({
               <path
                 d={roundedPolygonPath(shape.hull)}
                 fill={shape.color}
-                fillOpacity={hoveredPull === shape.index ? 0.22 : 0.1}
+                fillOpacity={isLit(shape) ? 0.22 : 0.1}
                 stroke={shape.color}
-                strokeWidth={hoveredPull === shape.index ? 6 : 3.5}
+                strokeWidth={isLit(shape) ? 6 : 3.5}
                 strokeLinejoin="round"
               />
             </g>
@@ -510,22 +550,16 @@ export default function DungeonMap({
               <PackTipsMark key={`tips-${pack.g}`} pack={pack} />
             ))}
 
-          {/* Pull numbers at the centre of their outline, as in MDT. */}
+          {/* Pull numbers at the centre of their outline, as in MDT. One being carried leaves a faded
+              copy here, which is where it goes back to. */}
           {pullShapes?.map((shape) => (
-            <g key={`num-${shape.index}`} className="pointer-events-none">
-              <circle cx={shape.center.x} cy={shape.center.y} r={22} fill="#0b0d12" fillOpacity={0.85} stroke={shape.color} strokeWidth={3} />
-              <text
-                x={shape.center.x}
-                y={shape.center.y}
-                textAnchor="middle"
-                dominantBaseline="central"
-                fontSize={24}
-                fontWeight={700}
-                fill={shape.color}
-              >
-                {shape.index + 1}
-              </text>
-            </g>
+            <PullNumber
+              key={`num-${shape.index}`}
+              shape={shape}
+              at={shape.center}
+              faded={shape === carried?.shape}
+              aimed={shape === carried?.into}
+            />
           ))}
 
           {/* Raid markers, the last of the map's content. Centred on the blip and 60 % of its
@@ -615,6 +649,7 @@ export default function DungeonMap({
         />
       )}
       {notice}
+      {carried && <CarriedPull carried={carried} scale={transform.scale} />}
     </div>
   )
 }
--- a/src/index.css
+++ b/src/index.css
@@ -53,7 +53,8 @@ body {
   user-select: none;
   cursor: grab;
 }
-.map-surface[data-panning='true'] {
+.map-surface[data-panning='true'],
+.map-surface[data-carrying='true'] {
   cursor: grabbing;
 }
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run --project app --reporter=verbose src/components/map/DungeonMap.test.tsx`
Expected: PASS, the 30 tests of `Dragging a pull’s number` included, with no console output.

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add src/components/map/usePullDrag.ts src/components/map/PullNumber.tsx src/components/map/CarriedPull.tsx src/components/map/DungeonMap.tsx src/components/map/DungeonMap.test.tsx src/index.css src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F <message file>
```

Message:

```
Let a pull's number be dragged onto another pull on the map

A mouse carries a number as soon as it travels. A finger holds it first: the
map's pan shares that finger, and a merge cannot be undone. The numbers still
let hovers and clicks through to the mobs they sit on.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 3: The page merges, and says how

**Files:**
- Modify: `src/routes/DungeonPage.tsx`, `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: Task 2's `onMergePull` and the attributes it lists; `actions.mergePull(from, into)`; `pullAfterMerge(selection: number[], into: number): number` from `src/lib/pullSelection.ts`; `joinPeer(room, count)`, `rows`, `row` and `packs`, already in the test file.
- Produces: nothing later code uses.

- [ ] **Step 1: Write the failing tests**

In `src/routes/DungeonPage.test.tsx`, insert before `describe('An open briefing', () => {`:

```tsx
describe('Merging by dragging a pull’s number on the map', () => {
  const mouse = { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1 }
  const surfaceOf = (container: HTMLElement) => container.querySelector<HTMLElement>('.map-surface')!
  /** The map laid out at its own size, so a pixel on screen is a pixel of the map. */
  const layOutMap = (container: HTMLElement) => {
    Object.defineProperty(surfaceOf(container), 'clientWidth', { configurable: true, value: 1920 })
    Object.defineProperty(surfaceOf(container), 'clientHeight', { configurable: true, value: 1280 })
    fireEvent.click(screen.getByTitle('Fit'))
  }
  /** Where pull `i`'s number is drawn. */
  const numberOf = (container: HTMLElement, i: number) => {
    const disc = container.querySelector(`[data-map-canvas] [data-pull-number="${i}"] circle`)!
    return { clientX: Number(disc.getAttribute('cx')), clientY: Number(disc.getAttribute('cy')) }
  }
  const catchNumber = (container: HTMLElement, i: number) =>
    fireEvent.pointerDown(container.querySelector('[data-map-canvas]')!, { ...mouse, ...numberOf(container, i) })
  const carryTo = (container: HTMLElement, i: number) =>
    fireEvent.pointerMove(surfaceOf(container), { ...mouse, ...numberOf(container, i) })
  const letGo = (container: HTMLElement) => fireEvent.pointerUp(surfaceOf(container), { ...mouse, buttons: 0 })
  const label = () => screen.queryByTestId('carried-pull')?.querySelector('div')?.textContent ?? null
  const selected = (container: HTMLElement) =>
    rows(container).flatMap((li, i) => (li.hasAttribute('data-selected') ? [i] : []))

  it.each([
    ['down the list', 1, 3, 2],
    ['up the list', 3, 1, 1],
  ])('joins the two pulls in the target’s colour, dragged %s, and selects them alone', async (way, from, into, merged) => {
    const { container, peer, placeOf } = await joinPeer(way === 'up the list' ? 'MRGUPW' : 'MRGDWN', 5)
    layOutMap(container)
    const { color } = peer.result.current.route.pulls[into]
    fireEvent.click(row(container, 0))

    catchNumber(container, from)
    carryTo(container, into)
    expect(label()).toBe(`Merge into pull ${into + 1}`)
    letGo(container)

    await waitFor(() => expect(peer.result.current.route.pulls).toHaveLength(4))
    const [target] = peer.result.current.route.pulls.slice(merged)
    expect([placeOf(from), placeOf(into)]).toEqual([merged, merged])
    expect(target.clones).toHaveLength(packs[from].members.length + packs[into].members.length)
    expect(target.color).toBe(color)
    expect(selected(container)).toEqual([merged])
    peer.unmount()
  })

  it('merges the dragged pull alone, out of several selected', async () => {
    const { container, peer, placeOf } = await joinPeer('MRGONE', 5)
    layOutMap(container)
    fireEvent.click(row(container, 0))
    fireEvent.click(row(container, 1), { ctrlKey: true })

    catchNumber(container, 1)
    carryTo(container, 4)
    letGo(container)
    await waitFor(() => expect(placeOf(1)).toBe(placeOf(4)))
    expect([0, 2, 3, 4].map(placeOf)).toEqual([0, 1, 2, 3])
    expect(selected(container)).toEqual([3])
    peer.unmount()
  })

  it('catches no number while a tool is picked, and shows none in the Codex tab', async () => {
    const { container, peer } = await joinPeer('MRGTOL', 3)
    layOutMap(container)
    for (const tool of ['Select', 'Erase']) {
      fireEvent.click(screen.getByRole('button', { name: tool }))
      catchNumber(container, 0)
      carryTo(container, 2)
      expect(label()).toBeNull()
      letGo(container)
      // The map panned instead: it is put back for the next press.
      fireEvent.click(screen.getByTitle('Fit'))
    }
    fireEvent.keyDown(document.body, { key: 'Escape' })
    catchNumber(container, 0)
    carryTo(container, 2)
    expect(label()).toBe('Merge into pull 3')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    letGo(container)

    fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
    await waitFor(() => expect(container.querySelector('[data-pull-number]')).toBeNull())
    peer.unmount()
  })

  it('merges nothing when a peer deletes the pull being dragged', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('MRGSRC', 4)
    layOutMap(container)
    catchNumber(container, 1)
    carryTo(container, 3)
    expect(label()).toBe('Merge into pull 4')
    edit((actions) => actions.removePull(1))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(label()).toBeNull()

    letGo(container)
    expect([0, 2, 3].map(placeOf)).toEqual([0, 1, 2])
    expect(rows(container)).toHaveLength(3)
    peer.unmount()
  })

  it('aims at nothing once a peer has deleted the pull aimed at', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('MRGDST', 4)
    layOutMap(container)
    catchNumber(container, 1)
    carryTo(container, 3)
    edit((actions) => actions.removePull(3))
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(label()).toBe('Pull 2')

    letGo(container)
    expect([0, 1, 2].map(placeOf)).toEqual([0, 1, 2])
    peer.unmount()
  })

  it('merges the two pulls it showed, when a peer has added one above both', async () => {
    const { container, peer, edit, placeOf } = await joinPeer('MRGADD', 4)
    layOutMap(container)
    catchNumber(container, 1)
    carryTo(container, 3)
    edit((actions) => actions.addPull(0))
    await waitFor(() => expect(rows(container)).toHaveLength(5))
    expect(label()).toBe('Merge into pull 5')

    letGo(container)
    await waitFor(() => expect(placeOf(1)).toBe(placeOf(3)))
    expect([0, 2, 3].map(placeOf)).toEqual([1, 2, 3])
    expect(selected(container)).toEqual([3])
    peer.unmount()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/routes/DungeonPage.test.tsx -t "Merging by dragging"`
Expected: FAIL, all 7, the first on `expected null to be 'Merge into pull 4'`.

- [ ] **Step 3: Merge, and select the merged pull**

In `src/routes/DungeonPage.tsx`:

```diff
--- a/src/routes/DungeonPage.tsx
+++ b/src/routes/DungeonPage.tsx
@@ -28,7 +28,7 @@ import { useRouteDoc } from '../lib/mdt/useRouteDoc'
 import { PULL_OUTLINE_PADDING, convexHull, expandPolygon, toPixels, type Point } from '../lib/geometry'
 import { useI18n } from '../lib/i18n/context'
 import { parseFocus } from '../lib/tips'
-import { currentOf } from '../lib/pullSelection'
+import { currentOf, pullAfterMerge } from '../lib/pullSelection'
 import type { CloneRef, Enemy } from '../lib/types'
 import { usePullSelection } from './usePullSelection'
 
@@ -485,6 +487,12 @@ function DungeonView({ slug, npcId, mode }: { slug: string; npcId?: string; mode
     })
   }, [mode, route, lookup])
 
+  /** A pull's number dropped on another pull: the merge of the pull's menu, whatever is selected. */
+  const mergePullInto = (from: number, into: number) => {
+    actions.mergePull(from, into)
+    setSelection([pullAfterMerge([from], into)])
+  }
+
   /** Which pull each mob belongs to: this is what ties the codex to the route. */
   const pullByNpc = useMemo(() => {
     const map = new Map<number, PullRef>()
@@ -712,6 +720,8 @@ function DungeonView({ slug, npcId, mode }: { slug: string; npcId?: string; mode
                   : null
               }
               onPullClick={(i) => setSelection([i])}
+              // With a tool picked, a press on the map is the tool's, as in MDT.
+              onMergePull={mode === 'route' && tool === null ? mergePullInto : undefined}
               focus={focus}
               showPackOutlines
               cursors={collab.status === 'off' ? undefined : collab.peers}
```

- [ ] **Step 4: Tell the reader**

In `src/lib/i18n/en.ts` then `src/lib/i18n/fr.ts`, `'route.hint'` ends with one more sentence:

```ts
  'route.hint':
    'Click a pack on the map to add it to the current pull. Ctrl+click targets a single mob. Clicking again removes it. In the list, Ctrl+click and Shift+click select several pulls. On the map, drag a pull’s number onto another pull to merge them; with a finger, hold the number first.',
```

```ts
  'route.hint':
    'Clique un pack sur la carte pour l’ajouter au pull courant. Ctrl+clic ne vise qu’un seul mob. Cliquer à nouveau retire. Dans la liste, Ctrl+clic et Shift+clic sélectionnent plusieurs pulls. Sur la carte, glisse le numéro d’un pull sur un autre pour les fusionner ; au doigt, maintiens d’abord le numéro.',
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run --project app --reporter=verbose src/routes/DungeonPage.test.tsx src/components/route`
Expected: PASS, with no console output.

Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -F <message file>
```

Message:

```
Merge the pull whose number is dropped on another, and select the result

Only the dragged pull merges, whatever is selected, as in MDT. A tool takes
the map's presses for itself, so no number is caught while one is picked. The
help under the pulls names the gesture, which nothing on the map shows.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

### Task 4: In a real browser, and the docs

**Files:**
- Create: `e2e/pull-drag.spec.ts`
- Modify: `README.md`, `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: the attributes of Task 2, and `EXPORT`, `PULLS`, `SLUG`, `forcesOf`, `importString`, `pullsAsRead`, `rows` from `e2e/pulls.ts`.
- Produces: nothing.

- [ ] **Step 1: Write the scenarios**

Create `e2e/pull-drag.spec.ts`:

```ts
// ABOUTME: Two pulls merged by dragging one's number onto the other on the map, in a real browser: with a mouse,
// ABOUTME: and with a finger on a phone, which holds the number first and touches no mob when it lifts in place.

import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { newParticipant } from './fixtures'
import { EXPORT, PULLS, SLUG, forcesOf, importString, pullsAsRead, rows } from './pulls'

const DESKTOP = { width: 1280, height: 720 }
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

type Spot = { x: number; y: number }

/** Where pull `pull`'s number is drawn, on screen. */
async function numberOf(page: Page, pull: number): Promise<Spot> {
  const box = (await page.locator(`[data-map-canvas] [data-pull-number="${pull}"] circle`).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The mob a tap at `spot` would reach, by its clone key. */
const mobAt = (page: Page, spot: Spot) =>
  page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-clone]')?.getAttribute('data-clone') ?? null, spot)

/** A number that covers a mob, by its pull. What lies beneath it is what a plain press there must reach. */
async function numberOverMob(page: Page) {
  for (let pull = 0; pull < PULLS; pull++) {
    const spot = await numberOf(page, pull)
    if (await mobAt(page, spot)) return { pull, spot }
  }
  throw new Error('no number of the route covers a mob')
}

/** Each row's mobs, without its forces: those read as a running total, which a merge above changes. */
const mobsOf = async (page: Page) => (await pullsAsRead(page)).map(({ mobs }) => mobs)

const carried = (page: Page) => page.getByTestId('carried-pull')
const currentRow = (page: Page) =>
  rows(page).evaluateAll((items) => items.findIndex((li) => li.getAttribute('aria-current') === 'true'))

/** Reads the MDT string this page copies in another browser, and expects the same pulls there. */
async function expectExported(page: Page) {
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const context = await newParticipant(page.context().browser()!, DESKTOP)
  const reader = await context.newPage()
  await reader.goto(`./#/d/${SLUG}/route`)
  await importString(reader, exported)
  await expect(rows(reader)).toHaveCount(await rows(page).count())
  expect(await pullsAsRead(reader)).toEqual(await pullsAsRead(page))
  await context.close()
}

test.describe('with a mouse', () => {
  test.use({ viewport: DESKTOP })

  test('a number dragged onto another pull’s merges the two, and a plain click on it still reaches the mob', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const before = await mobsOf(page)

    // A plain click reaches the mob under a number, and takes its pack off the pull it is on, then back.
    const { pull, spot } = await numberOverMob(page)
    await rows(page).nth(pull).locator(':scope > div').first().click()
    await page.mouse.click(spot.x, spot.y)
    await expect.poll(() => mobsOf(page)).not.toEqual(before)
    await page.mouse.click(spot.x, spot.y)
    await expect.poll(() => mobsOf(page)).toEqual(before)

    const united = (await forcesOf(page, 1)) + (await forcesOf(page, 4))

    const from = await numberOf(page, 1)
    const into = await numberOf(page, 4)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(into.x, into.y, { steps: 8 })
    await expect(carried(page)).toContainText('Merge into pull 5')
    // Back over its own place, then out again: nothing is lost on the way.
    await page.mouse.move(from.x, from.y, { steps: 4 })
    await expect(carried(page)).toContainText('Pull 2')
    await page.mouse.move(into.x, into.y, { steps: 4 })
    await expect(carried(page)).toContainText('Merge into pull 5')
    await page.mouse.up()

    await expect(rows(page)).toHaveCount(PULLS - 1)
    await expect(carried(page)).toHaveCount(0)
    expect(await currentRow(page)).toBe(3)
    expect(await forcesOf(page, 3)).toBe(united)
    const after = await mobsOf(page)
    expect([...after.slice(0, 3), ...after.slice(4)]).toEqual([before[0], before[2], before[3], ...before.slice(5)])
    await expectExported(page)
  })
})

test.describe('on a phone', () => {
  test.use(PHONE)

  /** One finger, driven as the browser receives it. Playwright's own touchscreen only taps. */
  const finger = (cdp: CDPSession) => ({
    down: ({ x, y }: Spot) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
    slide: async (a: Spot, b: Spot, steps = 8) => {
      for (let i = 1; i <= steps; i++) {
        const at = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] })
      }
    },
    up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  })

  test('a number held then dragged merges, and one held and let go, or swiped at once, changes no pull', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/route`)
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    const before = await pullsAsRead(page)
    const show = page.getByRole('group', { name: 'Show' })
    await show.getByRole('button', { name: 'Map' }).tap()
    const touch = finger(await page.context().newCDPSession(page))

    // Over a mob: elsewhere, the release would have none to touch by mistake.
    const { pull, spot } = await numberOverMob(page)
    await touch.down(spot)
    await expect(carried(page)).toContainText(`Pull ${pull + 1}`)
    await touch.up()
    await expect(carried(page)).toHaveCount(0)
    expect(await pullsAsRead(page)).toEqual(before)

    const place = await numberOf(page, 1)
    await touch.down(place)
    await touch.slide(place, { x: place.x + 60, y: place.y + 40 })
    await touch.up()
    const panned = await numberOf(page, 1)
    expect(Math.hypot(panned.x - place.x, panned.y - place.y), 'a swipe from a number pans the map').toBeGreaterThan(40)
    expect(await pullsAsRead(page)).toEqual(before)

    const into = await numberOf(page, 4)
    await touch.down(panned)
    await expect(carried(page)).toContainText('Pull 2')
    await touch.slide(panned, into)
    await expect(carried(page)).toContainText('Merge into pull 5')
    // Still before it lifts: Chromium takes a finger lifted on the move for a fling, and spends the next tap stopping it.
    await page.waitForTimeout(200)
    await touch.up()
    await expect(rows(page)).toHaveCount(PULLS - 1)
    await show.getByRole('button', { name: 'Route' }).tap()
    expect(await currentRow(page)).toBe(3)
    await expectExported(page)
  })
})
```

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/pull-drag.spec.ts`
Expected: 2 passed.

- [ ] **Step 3: See the finger's scenario fail without its guard**

In `src/components/map/usePullDrag.ts`, make `swallowsClick` return `swallow && false` in place of `swallow`, and run the spec again. (A bare `false` leaves `swallow` unused, which fails the build before any scenario runs.)
Expected: the phone scenario FAILS on `expect(await pullsAsRead(page)).toEqual(before)`: the finger that lifted in place took a pack off its pull. Put `return swallow` back, and check that `git diff --stat src/` prints nothing.

- [ ] **Step 4: Document it**

In `README.md`, insert before the line `- select several pulls in the list to merge, clear or delete them at once from that menu:`:

```markdown
- drag a pull's number on the map onto another pull, its number or its outline, to merge the two, as in
  MDT. With a finger, hold the number for a moment first: a finger that moves at once pans the map.
  Escape, or a drop anywhere else, puts the number back. A merge cannot be undone;
```

In `.claude/skills/testing/SKILL.md`:

- in the *Unit* row, after `` `map/viewport` ``, add `` , `map/pullDrag` ``;
- in the *End-to-end* row, insert after `once a pull added above it in another browser has pushed it down; `:

```markdown
a pull's number dragged with the mouse onto another pull's, which merges the two in the list and in the copied MDT string, after a plain click on a number has reached the mob beneath; and, on a phone, a number held then dragged that merges them too, where one held and lifted in place touches no mob and one swiped at once pans the map;
```

- the paragraph *Not covered directly* names `usePullDrag.ts`, and starts:

```markdown
**Not covered directly:** `lib/i18n/context.tsx`, `lib/keyLevel.tsx`,
`components/LocaleSwitcher.tsx`, `components/route/useHeldPull.ts`, `components/map/usePullDrag.ts`,
`routes/usePullSelection.ts`, `App.tsx` and `main.tsx`.
`context.tsx` and `LocaleSwitcher` are exercised by every component test through `renderEn` /
`renderFr`, and `keyLevel.tsx` through its consumers (`MobCard`, `MobStats`, `RoutePanel`) and
through `DungeonPage`, which provides it; `useHeldPull.ts` and `usePullSelection.ts` are exercised
through `DungeonPage`, beside a real peer, and `usePullDrag.ts` through `DungeonMap` and
`DungeonPage`; `App.tsx` and `main.tsx` are wiring. What remains in the scripts after their
```

- [ ] **Step 5: Run everything**

Run: `npm run typecheck`, then `npm test`, then `npm run test:e2e`. The last builds the site itself.
Expected: exit 0 each, every test passing. Report the counts.

- [ ] **Step 6: Commit**

```bash
git add e2e/pull-drag.spec.ts README.md .claude/skills/testing/SKILL.md
git commit -F <message file>
```

Message:

```
Prove the number's drag in a real browser, by mouse and by finger

Only a browser shows that a finger held then lifted in place still fires a
click on the mob beneath, which the map has to drop.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
