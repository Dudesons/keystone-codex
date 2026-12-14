# Straight lines, moving strokes and clearing drawings — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the route editor draws straight lines, moves any drawn object under Select, and deletes
every drawing at once, live for every peer, undoable without taking back a peer's edit, and
exported in a string MDT reads back the same way (#92).

**Architecture:** two new document actions, `moveObject` and `clearObjects`, in
`src/lib/mdt/useRouteDoc.ts`, on top of a pure `translateObject` in `objects.ts`. The
`UndoManager` gains a `deleteFilter` that never empties a stored object's field. One drag hook,
`useObjectDrag`, serves the note pins and the stroke bands. The tool strip gains *Line* and
*Delete all drawings*.

**Tech Stack:** React 19, TypeScript, Y.js 13.6 (`Y.UndoManager`), Vitest 4 with jsdom and Testing
Library, Playwright (Chromium).

**Spec:** `docs/plans/2026-12-14-drawing-tools-design.md`. Read it before any task: every decision
below argues from it.

## Global Constraints

- Every source file starts with two `// ABOUTME: ` lines.
- English in code, comments, commits; every UI string in both `src/lib/i18n/en.ts` and `fr.ts`.
- Comments describe the code as it is, never its history; never remove an existing comment unless
  it became false.
- TDD: watch each new test fail for the right reason before writing the code that passes it.
- `npm test` output must be pristine: run it with `--reporter=verbose`.
- Component test files carry `// @vitest-environment jsdom` and their own `afterEach(cleanup)`.
- Room codes in `useRouteDoc.test.tsx` are unique across the whole file (see `SilentSocket`'s note).
- Shell: `rm` is denied. `node`/`npm`/`npx` need `export PATH="/c/Program Files/nodejs:$PATH";`
  first, in the same Bash call.
- Git: stage files by name; never `--no-verify`; commit messages in the imperative, no prefix, a
  body that says why, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Out of scope, do not touch: route persistence (`storageKey`, the stash, loading), `RoutePanel.tsx`,
  text boxes (#57), floors (#19), selecting imported objects before adoption (#106), the brush's
  colours and sizes.
- Test commands: one file with `npx vitest run <path> --reporter=verbose`, one test with
  `-t "<name>"`; the whole suite with `npm test -- --reporter=verbose`; `npm run typecheck`;
  `npm run build`; `npm run test:e2e`.

## Files

| File | Task | Responsibility |
| --- | --- | --- |
| `src/lib/mdt/objects.ts` | 1 | `translateObject`, pure |
| `src/lib/mdt/useRouteDoc.ts` | 2, 3, 4 | `moveObject`, `undoMayDelete`, `clearObjects` |
| `src/components/map/useObjectDrag.ts` (new) | 5 | the drag gesture pins and bands share |
| `src/components/map/NoteLayer.tsx` | 6 | the pin drag through the hook, reporting a translation |
| `src/components/map/DungeonMap.tsx` | 6, 7 | `onMoveObject(id, by)`, the scale and the drag to `ObjectLayer` |
| `src/components/map/ObjectLayer.tsx` | 7 | dragging a stroke's band, the translated preview |
| `src/components/route/ObjectToolbar.tsx` | 8, 9 | the *Line* tool, *Delete all drawings* |
| `src/routes/DungeonPage.tsx` | 6, 8, 9 | `moveObject`, the line gesture, `clearObjects` |
| `src/lib/i18n/en.ts`, `fr.ts` | 8, 9 | `map.toolLine`, `map.clearDrawings` |
| `e2e/drawing-tools.spec.ts` (new) | 10 | two real browsers and a third reading the string |
| `README.md`, `.claude/skills/testing/SKILL.md` | 11 | docs |

---

### Task 1: `translateObject`

**Files:**
- Modify: `src/lib/mdt/objects.ts` (after `MDT_ARROW_DEFAULTS`, around line 245)
- Test: `src/lib/mdt/objects.test.ts`

**Interfaces:**
- Produces: `export function translateObject(object: MdtObject, by: Point): MdtObject`, which Task 2
  calls.

- [ ] **Step 1: Write the failing tests**

In `objects.test.ts`, extend the imports:

```ts
import { MAP_SCALE, toMdtCoords, toPixels } from '../geometry'
import {
  arrowAngle,
  luaToObjects,
  MDT_ARROW_DEFAULTS,
  MDT_STROKE_DEFAULTS,
  objectsToLua,
  translateObject,
} from './objects'
```

Append at the end of the file:

```ts
describe('translateObject', () => {
  const stroke: MdtStroke = {
    kind: 'stroke',
    points: [
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ],
    sublevel: 1,
    color: 'ff365c',
    size: 7,
    smooth: true,
    layer: -8,
    isArrow: false,
    from: 3,
    id: 'a:1',
  }
  const note: MdtNote = { kind: 'note', at: { x: 5, y: 6 }, sublevel: 1, text: 'here', from: 2, id: 'a:2' }

  it('shifts every point of a stroke, and nothing else', () => {
    expect(translateObject(stroke, { x: 3, y: -4 })).toEqual({
      ...stroke,
      points: [
        { x: 13, y: 16 },
        { x: 33, y: 36 },
      ],
    })
  })

  it('shifts a note’s position, and nothing else', () => {
    expect(translateObject(note, { x: -5, y: 10 })).toEqual({ ...note, at: { x: 0, y: 16 } })
  })

  it('leaves the object it was given as it was', () => {
    const before = structuredClone(stroke)
    translateObject(stroke, { x: 1, y: 1 })
    expect(stroke).toEqual(before)
  })
})

describe('objectsToLua — a moved object', () => {
  // Ten of MDT's units right and five down: whole units, so every moved coordinate is still one MDT
  // writes at one decimal, and the reread can be compared to six places.
  const by = toPixels(10, -5)

  runDrawn('synthesises a moved preset stroke, every point where the move put it', () => {
    const source = decodeMdtString(drawn).table
    const objects = luaToObjects(source)
    const index = objects.findIndex((o) => o.kind === 'stroke' && !o.isArrow)
    const original = objects[index] as MdtStroke
    const moved = translateObject(original, by) as MdtStroke

    const out = objectsToLua(
      source,
      objects.map((o, i) => (i === index ? moved : o)),
    )

    // Not handed back verbatim: the entry it was read from is not in the output.
    expect([...out.values()]).not.toContain(asTable(source.get('objects'))!.get(original.from!))
    const preset: LuaTable = new Map()
    preset.set('objects', out)
    const reread = luaToObjects(preset).find(
      (o): o is MdtStroke =>
        o.kind === 'stroke' &&
        Math.abs(o.points[0].x - moved.points[0].x) < 1e-6 &&
        Math.abs(o.points[0].y - moved.points[0].y) < 1e-6,
    )!
    expect(reread.points).toHaveLength(moved.points.length)
    reread.points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(moved.points[i].x, 6)
      expect(p.y).toBeCloseTo(moved.points[i].y, 6)
    })
  })

  runDrawn('keeps a moved arrow pointing the way it did', () => {
    const source = decodeMdtString(drawn).table
    const objects = luaToObjects(source)
    const index = objects.findIndex((o) => o.kind === 'stroke' && o.isArrow)
    const arrow = objects[index] as MdtStroke
    const moved = translateObject(arrow, by) as MdtStroke

    const out = objectsToLua(
      source,
      objects.map((o, i) => (i === index ? moved : o)),
    )

    // The moved arrow's entry is the one whose `l` starts where the moved arrow starts.
    const first = toMdtCoords(moved.points[0].x, moved.points[0].y)
    const entry = [...out.values()].map((v) => asTable(v)!).find((e) => {
      const l = asTable(e.get('l'))
      return l?.get(1) === first.x.toFixed(1) && l?.get(2) === first.y.toFixed(1)
    })!
    expect(asTable(entry.get('t'))!.get(1)).toBeCloseTo(arrowAngle(arrow.points), 9)
  })
})
```

- [ ] **Step 2: Run them to watch them fail**

Run: `npx vitest run src/lib/mdt/objects.test.ts --reporter=verbose`
Expected: FAIL. Vitest reports that `translateObject` is not exported from `./objects`, or that it
is not a function.

- [ ] **Step 3: Write the function**

In `objects.ts`, after `MDT_ARROW_DEFAULTS`:

```ts
/**
 * The object moved by `by`, in map pixels: every point of a stroke, or a note's position. No other
 * field changes, `from` and `id` included, so a moved preset object still claims its entry and
 * `objectsToLua` synthesises it because its points no longer match.
 */
export function translateObject(object: MdtObject, by: Point): MdtObject {
  const shift = (p: Point): Point => ({ x: p.x + by.x, y: p.y + by.y })
  return object.kind === 'note' ? { ...object, at: shift(object.at) } : { ...object, points: object.points.map(shift) }
}
```

- [ ] **Step 4: Run them to watch them pass**

Run: `npx vitest run src/lib/mdt/objects.test.ts --reporter=verbose`
Expected: PASS, the whole file.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/objects.ts src/lib/mdt/objects.test.ts
git commit -m "Translate a drawn object by an offset in map pixels" -m "The move action of #92 writes one field back to the document. Computing the shifted object in a pure function keeps that action small, and lets the export be tested without a Y.Doc."
```

---

### Task 2: `moveObject`

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`: the `objects` import (line 24), `readObjects` (lines
  172-182), `RouteActions` (after `removeObject`, around line 362), the actions (after
  `removeObject`, around line 950)
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `translateObject(object, by)` from Task 1.
- Produces: `RouteActions.moveObject(id: string, by: Point): void`, which Task 6 passes to the map.
  It also produces these test helpers at module scope in `useRouteDoc.test.tsx`, which Tasks 3 and
  4 use: `aLine()`, `aNote(text?)`, `objectById(route, id)`, `adoptDrawn(actions)`, and an
  `editAtOnce` whose `hostEdit` and `guestEdit` receive `(actions, route)`.

- [ ] **Step 1: Add the shared helpers and widen `editAtOnce`**

In `useRouteDoc.test.tsx`, change the objects import to:

```ts
import { luaToObjects, type MdtNote, type MdtObject, type MdtStroke } from './objects'
```

and add `toPixels` to the imports, from `'../geometry'`:

```ts
import { toPixels } from '../geometry'
```

In `editAtOnce`, change the two edit parameters and their calls, and add one sentence to its
comment:

```ts
 * Y.js's sense. The host builds its route with `setUp` once both are in the room. Each edit is
 * handed its own peer's route as it stands, for the ids it needs. A test that needs to act on the
 * converged document gives `afterwards`, which runs once both have resumed.
 */
function editAtOnce(
  room: string,
  setUp: (actions: RouteActions) => void,
  hostEdit: (actions: RouteActions, route: Route) => void,
  guestEdit: (actions: RouteActions, route: Route) => void,
```

```ts
    act(() => hostEdit(host.result.current.actions, host.result.current.route))
    act(() => guestEdit(guest.result.current.actions, guest.result.current.route))
```

Right after the `drawnHere` definition, add:

```ts
/** A line as the Line tool draws one: two points, MDT's stroke defaults. */
const aLine = (): MdtStroke => ({
  kind: 'stroke',
  points: [
    { x: 10, y: 20 },
    { x: 30, y: 40 },
  ],
  sublevel: 1,
  color: 'ff365c',
  size: 7,
  smooth: true,
  layer: -8,
  isArrow: false,
})

const aNote = (text = 'here'): MdtNote => ({ kind: 'note', at: { x: 5, y: 6 }, sublevel: 1, text })

const objectById = (route: Route, id: string) => route.objects.find((o) => o.id === id)

/**
 * Imports `drawnHere` and adopts its objects, so that each carries an id, with this session's undo
 * stack left empty: the note added to adopt them is undone at once. Where a test's undo must reach
 * one edit and nothing before it, a stack holding the edit that made the object would let an undo
 * that changes nothing pass on to that edit and delete the object (`UndoManager.js:63-111`).
 */
function adoptDrawn(actions: RouteActions) {
  actions.importRoute(drawnHere)
  actions.addObject(aNote('adopt'))
  actions.undo()
}
```

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, no test changed behaviour. `npm run typecheck` is clean too: the existing callers
ignore the new argument.

- [ ] **Step 2: Write the failing tests**

Add a new `describe` after `'Objects in the document'`:

```ts
describe('Moving an object', () => {
  it('moves a stroke’s points, and nothing else', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.moveObject(id, { x: 3, y: -4 }))
    expect(objectById(result.current.route, id)).toEqual({
      ...aLine(),
      id,
      points: [
        { x: 13, y: 16 },
        { x: 33, y: 36 },
      ],
    })
  })

  it('moves a note’s position, and nothing else', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aNote())))
    act(() => result.current.actions.moveObject(id, { x: -5, y: 10 }))
    expect(objectById(result.current.route, id)).toEqual({ ...aNote(), id, at: { x: 0, y: 16 } })
  })

  it('takes a move back in one undo, and puts it back in one redo', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.moveObject(id, { x: 3, y: -4 }))
    act(() => result.current.actions.undo())
    expect((objectById(result.current.route, id) as MdtStroke).points).toEqual(aLine().points)
    act(() => result.current.actions.redo())
    expect((objectById(result.current.route, id) as MdtStroke).points).toEqual([
      { x: 13, y: 16 },
      { x: 33, y: 36 },
    ])
  })

  it('writes nothing for a move that went nowhere', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.moveObject(id, { x: 0, y: 0 }))
    // One undo reaches the add: the move left no step of its own.
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toEqual([])
  })

  it('does nothing for an object that is not there', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(aLine()))
    const before = result.current.route.objects
    act(() => result.current.actions.moveObject('nobody:0', { x: 1, y: 1 }))
    expect(result.current.route.objects).toEqual(before)
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toEqual([])
  })

  runBothFixtures('exports a moved preset stroke where the move put it', () => {
    const { result } = mount()
    act(() => adoptDrawn(result.current.actions))
    const stroke = result.current.route.objects.find((o): o is MdtStroke => o.kind === 'stroke' && !o.isArrow)!
    // Whole MDT units, so the reread lands on the moved points to six places.
    act(() => result.current.actions.moveObject(stroke.id!, toPixels(10, -5)))

    const out = routeToLua(result.current.route)
    const original = asTable(result.current.route.source!.get('objects'))!
    expect([...asTable(out.get('objects'))!.values()]).not.toContain(original.get(stroke.from!))
    const moved = (objectById(result.current.route, stroke.id!) as MdtStroke).points
    const reread = luaToObjects(out).find(
      (o): o is MdtStroke => o.kind === 'stroke' && Math.abs(o.points[0].x - moved[0].x) < 1e-6,
    )!
    reread.points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(moved[i].x, 6)
      expect(p.y).toBeCloseTo(moved[i].y, 6)
    })
  })

  it('moves an object for a peer in the session', async () => {
    let id = ''
    const { host, guest } = await twoPeers('MOVESYNC', (actions) => void (id = actions.addObject(aLine())))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(1))

    act(() => host.result.current.actions.moveObject(id, { x: 3, y: -4 }))

    await waitFor(() =>
      expect((objectById(guest.result.current.route, id) as MdtStroke).points).toEqual([
        { x: 13, y: 16 },
        { x: 33, y: 36 },
      ]),
    )
    host.unmount()
    guest.unmount()
  })

  it('leaves a peer’s later move alone when I undo mine', async () => {
    // The guest draws the line, so the host's stack holds the host's move and nothing else.
    const { host, guest } = await twoPeers('MOVEOVER', () => {})
    let id = ''
    act(() => void (id = guest.result.current.actions.addObject(aLine())))
    await waitFor(() => expect(host.result.current.route.objects).toHaveLength(1))
    const pointsOf = (route: Route) => (objectById(route, id) as MdtStroke).points

    act(() => host.result.current.actions.moveObject(id, { x: 100, y: 0 }))
    await waitFor(() => expect(pointsOf(guest.result.current.route)[0]).toEqual({ x: 110, y: 20 }))
    act(() => guest.result.current.actions.moveObject(id, { x: 0, y: 50 }))
    const theirs = [
      { x: 110, y: 70 },
      { x: 130, y: 90 },
    ]
    await waitFor(() => expect(pointsOf(host.result.current.route)).toEqual(theirs))

    act(() => host.result.current.actions.undo())

    expect(pointsOf(host.result.current.route)).toEqual(theirs)
    await waitFor(() => expect(pointsOf(guest.result.current.route)).toEqual(theirs))
    host.unmount()
    guest.unmount()
  })
})
```

- [ ] **Step 3: Run them to watch them fail**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx -t "Moving an object" --reporter=verbose`
Expected: FAIL, `result.current.actions.moveObject is not a function`. Typecheck would also fail:
`moveObject` is not on `RouteActions`.

- [ ] **Step 4: Write the action**

In `useRouteDoc.ts`, import the translation:

```ts
import { luaToObjects, translateObject, type MdtObject } from './objects'
```

Split one object's reading out of `readObjects`, keeping the comment above it as it is:

```ts
const readObject = (map: ObjectMap): MdtObject => Object.fromEntries(map.entries()) as unknown as MdtObject

const readObjects = (stored: Y.Array<ObjectMap>): MdtObject[] => stored.toArray().map(readObject)
```

In `RouteActions`, after `removeObject(id: string): void`:

```ts
  /**
   * Moves one object by `by`, in map pixels. It writes a stroke's `points` or a note's `at` and no
   * other field, so a peer's change to another field at the same moment survives it. A move of
   * nothing writes nothing, and an id no object carries does nothing.
   */
  moveObject(id: string, by: Point): void
```

In the actions, after `removeObject`:

```ts
      moveObject: (id, by) => {
        // A press that never travelled is a click: no edit, and no undo step that takes back nothing.
        if (by.x === 0 && by.y === 0) return
        withObjects((objects) => {
          const stored = objects.toArray().find((map) => map.get('id') === id)
          if (!stored) return
          // Read from the document, not from React state, which can lag behind a peer's edit.
          const moved = translateObject(readObject(stored), by)
          // One field, not the whole object as `updateObject` writes it: each field of a `Y.Map` is
          // last-writer-wins, so writing the colour back too could undo a peer's colour change
          // landing at the same moment.
          if (moved.kind === 'note') stored.set('at', moved.at)
          else stored.set('points', moved.points)
        })
      },
```

- [ ] **Step 5: Run them to watch them pass**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, the whole file, with no console output. Then run `npm run typecheck`. Expected:
exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Move a drawn object by writing its position and nothing else" -m "Select moves every drawn object (#92). Writing the position alone, rather than every field as updateObject does, lets a peer's change to another field at the same instant survive the move."
```

---

### Task 3: undo never empties an object's field

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`. Add `undoMayDelete` after `MARKER_EDIT` (around line 97),
  and pass it in the `undoManager` memo (around line 713), whose comment gains one paragraph.
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `adoptDrawn`, `objectById`, the widened `editAtOnce` (Task 2), `moveObject` (Task 2).
- Produces: `export function undoMayDelete(item: Y.Item): boolean`, used only as the
  `UndoManager`'s `deleteFilter`.

- [ ] **Step 1: Write the failing tests**

Add a new `describe` after `'Undoing my own marker edits'`:

```ts
describe('Undoing an edit a peer made at the same instant', () => {
  /** Every object still drawable: a stroke with its points, a note with its place and its text. */
  const whole = (route: Route) =>
    route.objects.every((o) =>
      o.kind === 'stroke'
        ? Array.isArray(o.points) && o.points.length >= 2
        : o.kind === 'note' && o.at != null && typeof o.text === 'string',
    )
  const firstStroke = (route: Route) => route.objects.find((o): o is MdtStroke => o.kind === 'stroke')!
  const firstNote = (route: Route) => route.objects.find((o): o is MdtNote => o.kind === 'note')!

  runBothFixtures('keeps a stroke drawable when whoever won two moves at once undoes', () => {
    const hostBy = { x: 100, y: 0 }
    const guestBy = { x: 0, y: 100 }
    let original: MdtStroke | undefined
    let kept: MdtStroke['points'] = []
    editAtOnce(
      'MOVEBOTH',
      adoptDrawn,
      (actions, route) => {
        original = firstStroke(route)
        actions.moveObject(original.id!, hostBy)
      },
      (actions, route) => actions.moveObject(firstStroke(route).id!, guestBy),
      (host, guest) => {
        expect(whole(host)).toBe(true)
        expect(whole(guest)).toBe(true)
        expect((objectById(host, original!.id!) as MdtStroke).points).toEqual(kept)
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest, converged) => {
        // Y.js picks the winner by client id, which is random: read it off the merged document.
        const merged = (objectById(converged.host, original!.id!) as MdtStroke).points
        const hostWon = merged[0].x === original!.points[0].x + hostBy.x
        kept = merged
        ;(hostWon ? host : guest).undo()
      },
    )
  })

  runBothFixtures('keeps a note readable when whoever won two edits at once undoes', () => {
    let id = ''
    let kept = ''
    editAtOnce(
      'NOTEBOTH',
      adoptDrawn,
      (actions, route) => {
        const note = firstNote(route)
        id = note.id!
        actions.updateObject(id, { ...note, text: 'mine' })
      },
      (actions, route) => {
        const note = firstNote(route)
        actions.updateObject(note.id!, { ...note, text: 'theirs' })
      },
      (host, guest) => {
        expect(whole(host)).toBe(true)
        expect(whole(guest)).toBe(true)
        expect((objectById(host, id) as MdtNote).text).toBe(kept)
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest, converged) => {
        kept = (objectById(converged.host, id) as MdtNote).text
        ;(kept === 'mine' ? host : guest).undo()
      },
    )
  })

  runBothFixtures('keeps a peer’s colour change made while I moved the stroke', () => {
    let id = ''
    editAtOnce(
      'MOVECOLR',
      adoptDrawn,
      (actions, route) => {
        id = firstStroke(route).id!
        actions.moveObject(id, { x: 50, y: 0 })
      },
      (actions, route) => {
        const stroke = firstStroke(route)
        actions.updateObject(stroke.id!, { ...stroke, color: '4ade80' })
      },
      (host, guest) => {
        // `updateObject` writes every field, `points` too, so which points win is Y.js's call. The
        // colour is the guest's alone, because the move wrote `points` and nothing else.
        expect((objectById(host, id) as MdtStroke).color).toBe('4ade80')
        expect(guest.objects).toEqual(host.objects)
      },
    )
  })

  it('still takes back, in one undo, a marker set again after None', () => {
    // The filter is scoped to objects: applied to every key, it would keep this marker, whose key
    // had a value before None deleted it.
    const ref = packA[0]
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(ref, null))
    act(() => result.current.actions.setMarker(ref, 3))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
  })
})
```

- [ ] **Step 2: Run them to watch the first two fail**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx -t "at the same instant" --reporter=verbose`
Expected: the stroke test and the note test FAIL on `whole(host)` (`expected false to be true`):
the winner's undo emptied the key. The colour test and the marker test PASS already. They guard the
single-field write and the filter's scope.

- [ ] **Step 3: Write the filter**

In `useRouteDoc.ts`, after `MARKER_EDIT`:

```ts
/**
 * Whether undo may delete `item`, the `UndoManager`'s `deleteFilter`. It may not when `item` is a
 * field of a stored object, overwrote an earlier value, and is still the field's value.
 *
 * Undo puts earlier values back before it deletes anything (`yjs/src/utils/UndoManager.js:98-109`),
 * and putting one back overwrites `item`. So `item` is still the value here only when Yjs refused to
 * put the earlier one back, because another peer wrote the field since or at the same instant
 * (`yjs/src/structs/Item.js:207-222`). Deleting it then would leave the field with no value on every
 * peer: a stroke with no `points`, which neither the map nor the export can draw.
 *
 * Objects only. A marker key with no value is a mob with no marker, which is a state a route can be
 * in, and the same test on a marker would also keep a marker set again after *None* deleted its
 * key, which undo must take off.
 */
export function undoMayDelete(item: Y.Item): boolean {
  if (item.parentSub === null || item.left === null) return true
  const object = item.parent
  if (!(object instanceof Y.Map)) return true
  const objects = object._item?.parent
  if (!(objects instanceof Y.Array) || objects._item?.parentSub !== 'objects') return true
  return object._map.get(item.parentSub) !== item
}
```

In the `undoManager` memo:

```ts
      new Y.UndoManager(doc.getMap('route'), {
        trackedOrigins: new Set([OBJECT_EDIT, MARKER_EDIT]),
        captureTimeout: 0,
        deleteFilter: undoMayDelete,
      }),
```

Add this paragraph at the end of the memo's comment, before its closing `*/`:

```ts
   *
   * `deleteFilter` keeps a field of an object that an undo could not take back: see `undoMayDelete`.
```

- [ ] **Step 4: Run the file to watch everything pass**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, every test in the file, the earlier undo tests included. Then run
`npm run typecheck`. Expected: exit 0. If `Y.Item`'s `parent` or `_map` does not typecheck, read
`node_modules/yjs/dist/src/structs/Item.d.ts` and `types/AbstractType.d.ts` rather than casting
blindly.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Keep an object's field when undo cannot put the earlier value back" -m "When two peers set one field at the same instant and the winner undoes, Yjs deletes the winning value and refuses to restore the earlier one, which leaves the field empty on every peer: a stroke with no points breaks the map and the export. Markers are left out, because the same filter on every key would keep a marker set again after None, which undo must take off."
```

---

### Task 4: `clearObjects`

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`. Add `readRouteObjects` beside `readMarkers` (around line
  190) and use it in `readRoute` (line 252). Add `currentObjects` beside `currentMarkers` (around
  line 690), `clearObjects` to `RouteActions` after `moveObject`, the action after `moveObject`, and
  `currentObjects` to the actions memo's dependencies.
- Test: `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `aLine`, `aNote`, `editAtOnce` (Task 2).
- Produces: `RouteActions.clearObjects(): void`, which Task 9 calls.

- [ ] **Step 1: Write the failing tests**

Add a new `describe` after `'Moving an object'`:

```ts
describe('Clearing every object', () => {
  /** What the route shows, one word per object, in no particular order. */
  const shown = (route: Route) =>
    route.objects.map((o) => (o.kind === 'note' ? o.text : `stroke ${o.color}`)).sort()
  const theirLine = (): MdtStroke => ({ ...aLine(), color: '4ade80' })

  it('deletes every object, and one undo brings them all back', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(aNote('mine')))
    act(() => void result.current.actions.addObject(aLine()))
    act(() => result.current.actions.clearObjects())
    expect(result.current.route.objects).toEqual([])
    act(() => result.current.actions.undo())
    expect(shown(result.current.route)).toEqual(['mine', 'stroke ff365c'])
  })

  it('writes nothing on a route with no object', () => {
    const { result } = mount()
    act(() => result.current.actions.clearObjects())
    expect(result.current.canUndo).toBe(false)
  })

  runBothFixtures('takes an imported route’s drawings out of its export', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    act(() => result.current.actions.clearObjects())
    expect(result.current.route.objects).toEqual([])
    expect(luaToObjects(routeToLua(result.current.route))).toEqual([])
  })

  runBothFixtures('brings an imported route back as it was, export and all, in one undo', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const exported = encodeMdtString(routeToLua(result.current.route))
    act(() => result.current.actions.clearObjects())
    act(() => result.current.actions.undo())
    expect(encodeMdtString(routeToLua(result.current.route))).toBe(exported)
  })

  runBothFixtures('keeps a preset entry it cannot read', () => {
    // MDT writes `shown: false` for a stroke its author undid; we skip it, so we do not delete it.
    const table = decodeMdtString(drawnHere).table
    const raw = asTable(table.get('objects'))!
    const hiddenKey = [...raw.keys()].find((k): k is number => typeof k === 'number')!
    asTable(asTable(raw.get(hiddenKey))!.get('d'))!.set(4, false)
    const { result } = mount()
    act(() => void result.current.actions.importRoute(encodeMdtString(table)))

    act(() => result.current.actions.clearObjects())

    const objects = asTable(routeToLua(result.current.route).get('objects'))!
    expect(objects.size).toBe(1)
    expect(asTable(asTable(objects.get(1))!.get('d'))!.get(4)).toBe(false)
  })

  it('clears for a peer in the session', async () => {
    const { host, guest } = await twoPeers('CLEARSYNC', (actions) => {
      actions.addObject(aNote('mine'))
      actions.addObject(aLine())
    })
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(2))
    act(() => host.result.current.actions.clearObjects())
    await waitFor(() => expect(guest.result.current.route.objects).toEqual([]))
    host.unmount()
    guest.unmount()
  })

  it('keeps a stroke a peer drew while I cleared, through my undo', () => {
    editAtOnce(
      'CLEARBOTH',
      (actions) => void actions.addObject(aNote('mine')),
      (actions) => actions.clearObjects(),
      (actions) => void actions.addObject(theirLine()),
      (host, guest) => {
        expect(shown(host)).toEqual(['mine', 'stroke 4ade80'])
        expect(shown(guest)).toEqual(['mine', 'stroke 4ade80'])
      },
      (host) => host.undo(),
    )
  })

  it('keeps a stroke a peer drew while I cleared, through my undo and my redo', () => {
    editAtOnce(
      'CLEARREDO',
      (actions) => void actions.addObject(aNote('mine')),
      (actions) => actions.clearObjects(),
      (actions) => void actions.addObject(theirLine()),
      (host, guest) => {
        expect(shown(host)).toEqual(['stroke 4ade80'])
        expect(shown(guest)).toEqual(['stroke 4ade80'])
      },
      (host) => {
        host.undo()
        host.redo()
      },
    )
  })

  it('keeps a stroke a peer drew after I cleared, through my undo and my redo', async () => {
    const { host, guest } = await twoPeers('CLEARAFTER', (actions) => void actions.addObject(aNote('mine')))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(1))
    act(() => host.result.current.actions.clearObjects())
    await waitFor(() => expect(guest.result.current.route.objects).toEqual([]))
    act(() => void guest.result.current.actions.addObject(theirLine()))
    await waitFor(() => expect(host.result.current.route.objects).toHaveLength(1))

    act(() => host.result.current.actions.undo())
    await waitFor(() => expect(shown(guest.result.current.route)).toEqual(['mine', 'stroke 4ade80']))
    act(() => host.result.current.actions.redo())
    await waitFor(() => expect(shown(guest.result.current.route)).toEqual(['stroke 4ade80']))
    expect(shown(host.result.current.route)).toEqual(['stroke 4ade80'])
    host.unmount()
    guest.unmount()
  })
})
```

- [ ] **Step 2: Run them to watch them fail**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx -t "Clearing every object" --reporter=verbose`
Expected: FAIL, `result.current.actions.clearObjects is not a function`.

- [ ] **Step 3: Write the reading and the action**

Beside `readMarkers`:

```ts
/**
 * The route's objects: the document's own once an object edit has adopted them, and until then a
 * reading of `source`, as `readMarkers` reads the markers.
 */
function readRouteObjects(root: Y.Map<unknown>, source: LuaTable | undefined): MdtObject[] {
  // Absent until the first object edit: while it is, `objects` stays derived from `source`
  // exactly as before this key existed at all, so a session that never draws never writes it.
  const stored = root.get('objects') as Y.Array<ObjectMap> | undefined
  if (stored) return readObjects(stored)
  return source ? luaToObjects(source) : []
}
```

In `readRoute`, replace the two-line comment and the two lines that compute `objects` with:

```ts
  const objects = readRouteObjects(root, source)
```

Beside `currentMarkers`:

```ts
  /** The objects as the route shows them right now, read from the document rather than from state. */
  const currentObjects = useCallback(() => {
    const root = doc.getMap('route')
    return readRouteObjects(root, decodeSource(root.get('source') as string | undefined))
  }, [doc])
```

In `RouteActions`, after `moveObject`:

```ts
  /**
   * Deletes every object the route shows, everyone's, in one undo step. An entry of the preset that
   * `luaToObjects` cannot read stays in `source`, untouched: we do not delete what we cannot show.
   * A route with no object writes nothing.
   */
  clearObjects(): void
```

In the actions, after `moveObject`:

```ts
      clearObjects: () => {
        // Nothing to clear means nothing written: no adoption, and no undo step that takes back
        // nothing, as `clearMarkers` does.
        if (currentObjects().length === 0) return
        withObjects((objects) => objects.delete(0, objects.length))
      },
```

Add `currentObjects` to the memo's dependency array:

```ts
    [doc, withPulls, withObjects, withMarkers, currentMarkers, currentObjects, nextObjectId, undoManager],
```

- [ ] **Step 4: Run the file to watch everything pass**

Run: `npx vitest run src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: PASS, the whole file, no console output. Then run `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx
git commit -m "Delete every drawn object in one undoable step" -m "MDT's Delete ALL drawings removes everyone's objects (#92); here it is one undo step. Entries the reader cannot show stay in the source, as Clear all markers leaves them."
```

---

### Task 5: `useObjectDrag`

**Files:**
- Create: `src/components/map/useObjectDrag.ts`
- Test: `src/components/map/useObjectDrag.test.tsx` (new)

**Interfaces:**
- Produces, for Tasks 6 and 7:

```ts
export interface ObjectDrag {
  dragging: { id: string; by: Point } | null
  press(id: string, e: ReactPointerEvent<Element>): void
  move(id: string, e: ReactPointerEvent<Element>): void
  release(id: string, e: ReactPointerEvent<Element>): void
  cancel(id: string, e: ReactPointerEvent<Element>): void
  swallowClick(): boolean
}
export function useObjectDrag(scale: number, onMove: ((id: string, by: Point) => void) | undefined): ObjectDrag
```

- [ ] **Step 1: Write the failing tests**

```tsx
// ABOUTME: Tests the drag pins and strokes share: the threshold, the translation over the scale,
// ABOUTME: the preview while it moves, and the click its release fires, swallowed once.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Point } from '../../lib/geometry'
import { renderEn } from '../../test/render'
import { useObjectDrag } from './useObjectDrag'

/** The harness needs no words, but every component test mounts through the locale provider. */
const render = renderEn

afterEach(cleanup)

beforeAll(() => {
  // jsdom implements neither method.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})

/** Two objects under one drag, as a layer holds several: `a` and `b`. */
function Harness({
  scale = 0.5,
  onMove,
  onClick,
}: {
  scale?: number
  onMove?: (id: string, by: Point) => void
  onClick?: (id: string) => void
}) {
  const drag = useObjectDrag(scale, onMove)
  return (
    <div data-testid="layer" data-dragging={drag.dragging ? `${drag.dragging.id} ${drag.dragging.by.x} ${drag.dragging.by.y}` : ''}>
      {['a', 'b'].map((id) => (
        <div
          key={id}
          data-testid={id}
          onPointerDown={(e) => drag.press(id, e)}
          onPointerMove={(e) => drag.move(id, e)}
          onPointerUp={(e) => drag.release(id, e)}
          onPointerCancel={(e) => drag.cancel(id, e)}
          onClick={() => {
            if (!drag.swallowClick()) onClick?.(id)
          }}
        />
      ))}
    </div>
  )
}

const drag = (el: HTMLElement, to: { x: number; y: number }) => {
  fireEvent.pointerDown(el, { clientX: 100, clientY: 200, pointerId: 1 })
  fireEvent.pointerMove(el, { clientX: to.x, clientY: to.y, pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: to.x, clientY: to.y, pointerId: 1 })
}

describe('useObjectDrag', () => {
  it('reports one move on release, the hand’s travel over the scale', () => {
    const moves: [string, Point][] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    drag(screen.getByTestId('a'), { x: 140, y: 220 })
    // (140 − 100) / 0.5 = 80, (220 − 200) / 0.5 = 40
    expect(moves).toEqual([['a', { x: 80, y: 40 }]])
  })

  it('reports nothing for a press that stays under the threshold, and lets its click through', () => {
    const moves: unknown[] = []
    const clicks: string[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} onClick={(id) => clicks.push(id)} />)
    drag(screen.getByTestId('a'), { x: 103, y: 202 })
    fireEvent.click(screen.getByTestId('a'))
    expect(moves).toEqual([])
    expect(clicks).toEqual(['a'])
  })

  it('swallows the click its own release fires, and only that one', () => {
    const clicks: string[] = []
    render(<Harness onMove={() => {}} onClick={(id) => clicks.push(id)} />)
    drag(screen.getByTestId('a'), { x: 140, y: 220 })
    fireEvent.click(screen.getByTestId('a'))
    expect(clicks).toEqual([])
    fireEvent.click(screen.getByTestId('a'))
    expect(clicks).toEqual(['a'])
  })

  it('lets the next press’s click through when no click followed a drag', () => {
    // A touch drag fires no click after it: a flag left set would eat the next tap.
    const clicks: string[] = []
    render(<Harness onMove={() => {}} onClick={(id) => clicks.push(id)} />)
    drag(screen.getByTestId('a'), { x: 140, y: 220 })
    drag(screen.getByTestId('a'), { x: 100, y: 200 })
    fireEvent.click(screen.getByTestId('a'))
    expect(clicks).toEqual(['a'])
  })

  it('shows the travel while the hand moves, and nothing once released', () => {
    render(<Harness onMove={() => {}} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('a 80 40')
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })

  it('moves nothing when the browser cancels the gesture', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1 })
    fireEvent.pointerCancel(a, { pointerId: 1 })
    expect(moves).toEqual([])
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })

  it('takes the pointer only once the drag is confirmed', () => {
    const capture = vi.spyOn(Element.prototype, 'setPointerCapture')
    try {
      render(<Harness onMove={() => {}} />)
      const a = screen.getByTestId('a')
      fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
      fireEvent.pointerMove(a, { clientX: 102, clientY: 201, pointerId: 1 })
      expect(capture).not.toHaveBeenCalled()
      fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1 })
      expect(capture).toHaveBeenCalledTimes(1)
    } finally {
      capture.mockRestore()
    }
  })

  it('starts no drag from a button other than the primary', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1, button: 2 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1 })
    fireEvent.pointerUp(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
  })

  it('ignores another object’s events while one is pressed', () => {
    const moves: unknown[] = []
    render(<Harness onMove={(id, by) => moves.push([id, by])} />)
    fireEvent.pointerDown(screen.getByTestId('a'), { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(screen.getByTestId('b'), { clientX: 140, clientY: 220, pointerId: 1 })
    fireEvent.pointerUp(screen.getByTestId('b'), { clientX: 140, clientY: 220, pointerId: 1 })
    expect(moves).toEqual([])
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })

  it('starts nothing when there is no way to move', () => {
    render(<Harness />)
    const a = screen.getByTestId('a')
    fireEvent.pointerDown(a, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(a, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(screen.getByTestId('layer').dataset.dragging).toBe('')
  })
})
```

- [ ] **Step 2: Run them to watch them fail**

Run: `npx vitest run src/components/map/useObjectDrag.test.tsx --reporter=verbose`
Expected: FAIL. Vite cannot resolve `./useObjectDrag`.

- [ ] **Step 3: Write the hook**

```ts
// ABOUTME: The drag a pin and a stroke share under Select: a press, travel past a threshold, a release.
// ABOUTME: Reports one translation in map pixels on release, and swallows the click that follows it.

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../../lib/geometry'

/** How far a press must travel, in container pixels, before it reads as a drag rather than a
    click. Matches `DungeonMap`'s own pan threshold, for the same reason: below it, a hand is not
    yet steady enough to mean "move this", and a plain click must still land as one. */
const DRAG_THRESHOLD = 4

export interface ObjectDrag {
  /** The object a confirmed drag carries, and how far so far, in map pixels. */
  dragging: { id: string; by: Point } | null
  /** A press on object `id`. Only the primary button starts a drag, and only with `onMove`. */
  press(id: string, e: ReactPointerEvent<Element>): void
  move(id: string, e: ReactPointerEvent<Element>): void
  release(id: string, e: ReactPointerEvent<Element>): void
  /** The browser took the gesture back, a touch interrupted say: nothing moves. */
  cancel(id: string, e: ReactPointerEvent<Element>): void
  /** Whether the `click` now arriving is the one a drag's release fires, which the caller drops. */
  swallowClick(): boolean
}

/**
 * The drag of `NoteLayer`'s pins and `ObjectLayer`'s strokes.
 *
 * The translation is the pointer's travel divided by the map's `scale`, so the object follows the
 * hand at any zoom. It is reported once, on release: peers see a move once it is made, as MDT's do
 * (`Modules/LiveSession.lua:155-164`). Meanwhile `dragging` carries it for the caller's own preview.
 *
 * One gesture at a time: the `id` each handler passes is checked against the press's, so a stray
 * event from another object under the hand changes nothing.
 */
export function useObjectDrag(scale: number, onMove: ((id: string, by: Point) => void) | undefined): ObjectDrag {
  const gesture = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null)
  // A drag's own release also fires a `click`: the browser's own sequencing, not something a
  // handler can opt out of. Left unguarded, that click would select, open or close the very object
  // the drag just moved. Set once a drag moved, and cleared by the click it is there to catch.
  const justDragged = useRef(false)
  const [dragging, setDragging] = useState<{ id: string; by: Point } | null>(null)

  const travel = (e: ReactPointerEvent<Element>, from: { x: number; y: number }): Point => ({
    x: (e.clientX - from.x) / scale,
    y: (e.clientY - from.y) / scale,
  })

  /** Ends the gesture on `id`, returning it if it was a confirmed drag. */
  const end = (id: string, e: ReactPointerEvent<Element>) => {
    const g = gesture.current
    if (!g || g.id !== id) return null
    gesture.current = null
    if (!g.moved) return null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    setDragging(null)
    return g
  }

  return {
    dragging,
    press: (id, e) => {
      // A touch drag fires no click after it, so a flag left from the last drag would swallow this
      // press's own click. A new press is a new gesture.
      justDragged.current = false
      if (!onMove || e.button !== 0) return
      gesture.current = { id, x: e.clientX, y: e.clientY, moved: false }
    },
    move: (id, e) => {
      const g = gesture.current
      if (!g || g.id !== id) return
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > DRAG_THRESHOLD) {
        g.moved = true
        // Captured only once a drag is confirmed, as `DungeonMap`'s pan does: there is no reason to
        // hold the pointer before there is a gesture to hold it for.
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      if (g.moved) setDragging({ id, by: travel(e, g) })
    },
    release: (id, e) => {
      const g = end(id, e)
      if (!g) return
      justDragged.current = true
      onMove?.(id, travel(e, g))
    },
    cancel: (id, e) => void end(id, e),
    swallowClick: () => {
      const swallow = justDragged.current
      justDragged.current = false
      return swallow
    },
  }
}
```

- [ ] **Step 4: Run them to watch them pass**

Run: `npx vitest run src/components/map/useObjectDrag.test.tsx --reporter=verbose`
Expected: PASS, all ten, no console output.

- [ ] **Step 5: Commit**

```bash
git add src/components/map/useObjectDrag.ts src/components/map/useObjectDrag.test.tsx
git commit -m "Share one drag gesture between pins and strokes" -m "Pins already drag, and strokes are about to (#92): one hook keeps the threshold, the capture and the swallowed click in one place. A new press clears the swallow flag, because a touch drag fires no click and a flag left set would eat the next tap."
```

---

### Task 6: pins move by a translation

**Files:**
- Modify: `src/components/map/NoteLayer.tsx`, `src/components/map/DungeonMap.tsx` (the
  `onMoveObject` prop, lines 118-119), and `src/routes/DungeonPage.tsx` (`onMoveObject`, lines
  673-680)
- Test: `src/components/map/NoteLayer.test.tsx` and `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `useObjectDrag` (Task 5), `actions.moveObject` (Task 2).
- Produces: `NoteLayer`'s `onMove?: (id: string, by: Point) => void` and `DungeonMap`'s
  `onMoveObject?: (id: string, by: Point) => void`, which Task 7 passes on to `ObjectLayer`.

- [ ] **Step 1: Change the NoteLayer tests**

In `NoteLayer.test.tsx`, replace `'reports a drag as one move, in map pixels'` with:

```ts
  it('reports a drag as one move, by the hand’s travel in map pixels', () => {
    const moved: [string, { x: number; y: number }][] = []
    renderEn(
      <NoteLayer notes={notesWithIds} transform={transform} onMove={(id, by) => moved.push([id, by])} />,
    )
    const pin = screen.getByTestId('note-pin-0')
    fireEvent.pointerDown(pin, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(pin, { clientX: 140, clientY: 220, pointerId: 1 })
    fireEvent.pointerUp(pin, { clientX: 140, clientY: 220, pointerId: 1 })

    // (140 − 100) / 0.5 = 80, (220 − 200) / 0.5 = 40: the note goes as far as the hand did, from
    // wherever on the pin the hand pressed.
    expect(moved).toEqual([['note-0', { x: 80, y: 40 }]])
  })

  it('carries the pin with the hand while it is dragged', () => {
    renderEn(<NoteLayer notes={notesWithIds} transform={transform} onMove={() => {}} />)
    const pin = screen.getByTestId('note-pin-0')
    fireEvent.pointerDown(pin, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(pin, { clientX: 140, clientY: 220, pointerId: 1 })
    // toContainerPoint of (100 + 80, 200 + 40): 180 * 0.5 + 10 = 100, 240 * 0.5 + 20 = 140
    expect(pin.style.transform).toBe('translate(100px, 140px)')
    fireEvent.pointerUp(pin, { clientX: 140, clientY: 220, pointerId: 1 })
    // Back where the note is: moving it is the page's business, which this test leaves undone.
    expect(pin.style.transform).toBe('translate(60px, 120px)')
  })

  it('moves nothing when the browser cancels a drag', () => {
    const moved: unknown[] = []
    renderEn(<NoteLayer notes={notesWithIds} transform={transform} onMove={(id, by) => moved.push([id, by])} />)
    const pin = screen.getByTestId('note-pin-0')
    fireEvent.pointerDown(pin, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(pin, { clientX: 140, clientY: 220, pointerId: 1 })
    fireEvent.pointerCancel(pin, { pointerId: 1 })
    expect(moved).toEqual([])
    expect(pin.style.transform).toBe('translate(60px, 120px)')
  })
```

In the same file, the two other tests that type `onMove={(id, at) => ...}` keep working: rename
their parameter `at` to `by` for honesty, and change nothing else.

- [ ] **Step 2: Strengthen the page test**

In `DungeonPage.test.tsx`, inside `describe('The drawing tools', ...)`, add these helpers at the
top of the block:

```ts
  /**
   * jsdom lays the map out at zero, so its fit has scale zero and every point a gesture reports is
   * `NaN`. The size the session test below gives the map, then a fit to it.
   */
  const sizeMap = (container: HTMLElement) => {
    const surface = container.querySelector('.map-surface')!
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 2000 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 1000 })
    fireEvent.click(screen.getByTitle('Fit'))
  }

  /** Where a pin sits, read off its transform. */
  const pinAt = (pin: Element) => {
    const [, x, y] = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec((pin as HTMLElement).style.transform)!
    return { x: Number(x), y: Number(y) }
  }
```

Replace `'moves a note by dragging its pin with the select tool active'` with:

```ts
  it('moves a note as far as the hand carried it, wherever on the pin the hand pressed', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    const pin = () => container.querySelector('[data-testid="note-pin-0"]')!
    const before = pinAt(pin())

    // Five pixels inside the pin, not on its corner: the pin's corner must land seventy pixels on,
    // not under the release point.
    fireEvent.pointerDown(pin(), { clientX: 25, clientY: 25, pointerId: 2 })
    fireEvent.pointerMove(pin(), { clientX: 95, clientY: 25, pointerId: 2 })
    fireEvent.pointerUp(pin(), { clientX: 95, clientY: 25, pointerId: 2 })

    const after = pinAt(pin())
    expect(after.x - before.x).toBeCloseTo(70, 6)
    expect(after.y - before.y).toBeCloseTo(0, 6)
  })
```

- [ ] **Step 3: Run them to watch them fail**

Run: `npx vitest run src/components/map/NoteLayer.test.tsx src/routes/DungeonPage.test.tsx -t "drag|hand" --reporter=verbose`
Expected: FAIL. The layer still reports a position, `{ x: 260, y: 400 }`. The pin does not follow
the hand while it moves. The page test sees 75 rather than 70.

- [ ] **Step 4: Move NoteLayer onto the hook**

In `NoteLayer.tsx`:

- Imports: drop `toMapPoint`, keep `useRef` (`rootRef` still needs it), and add the hook:

```ts
import { useEffect, useRef, useState } from 'react'
import type { Point } from '../../lib/geometry'
import type { MdtNote } from '../../lib/mdt/objects'
import { useI18n } from '../../lib/i18n/context'
import { useObjectDrag } from './useObjectDrag'
import { toContainerPoint, type Transform } from './viewport'
```

- Delete `DRAG_THRESHOLD` and its comment (it moved into the hook), and the `drag` and `justDragged`
  refs with their comments (both moved there too).
- The `onMove` prop:

```ts
  /** Dragging a pin, by how far in map pixels. Fires once, on release. */
  onMove?: (id: string, by: Point) => void
```

- In the body, after `rootRef`:

```ts
  const drag = useObjectDrag(transform.scale, onMove)
```

- In the map over notes, place a pin where the hand has carried it:

```ts
        // Carried by the hand while it is dragged, back to `note.at` once the page writes the move.
        const by = note.id != null && drag.dragging?.id === note.id ? drag.dragging.by : null
        const at = toContainerPoint(transform, by ? { x: note.at.x + by.x, y: note.at.y + by.y } : note.at)
```

- The pointer handlers and the click:

```tsx
            onPointerDown={(e) => {
              // (keep the existing comment block here unchanged)
              if (!onSelect && !onMove && !drawingActive) return
              e.stopPropagation()
              // Only the select tool can actually move this note, and only once it carries an id
              // (see the note on `selected` above) — a drawing tool still needed the stop above,
              // but has nothing to start a drag with.
              if (!onMove || !note.id) return
              drag.press(note.id, e)
            }}
            onPointerMove={(e) => note.id && drag.move(note.id, e)}
            onPointerUp={(e) => note.id && drag.release(note.id, e)}
            onPointerCancel={(e) => note.id && drag.cancel(note.id, e)}
            onClick={() => {
              // The click a drag's own release fires: it moved the note already, and must not also
              // toggle it open or closed.
              if (drag.swallowClick()) return
              // (keep the rest of the existing handler unchanged)
```

In `DungeonMap.tsx`, change the prop:

```ts
  /** Dragging an object, by how far in map pixels. Fires once, on release. */
  onMoveObject?: (id: string, by: Point) => void
```

In `DungeonPage.tsx`, replace the `onMoveObject` expression with:

```tsx
              onMoveObject={tool === 'select' ? actions.moveObject : undefined}
```

If `Point` is then unused in `DungeonPage.tsx`, leave the import. The drawing memo still uses it.
Check with `npm run typecheck`.

- [ ] **Step 5: Run them to watch them pass**

Run: `npx vitest run src/components/map/NoteLayer.test.tsx src/components/map/DungeonMap.test.tsx src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, all three files, no console output. Then run `npm run typecheck`. Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/components/map/NoteLayer.tsx src/components/map/NoteLayer.test.tsx src/components/map/DungeonMap.tsx src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx
git commit -m "Move a note by the hand's travel rather than to the release point" -m "A dropped note used to land with its pin's corner under the release point. Reporting the hand's travel moves it as far as it was carried, and lets the document write one field."
```

---

### Task 7: strokes move under Select

**Files:**
- Modify: `src/components/map/ObjectLayer.tsx`, and in `src/components/map/DungeonMap.tsx` the
  committed `ObjectLayer` (around line 415)
- Test: `src/components/map/ObjectLayer.test.tsx`, `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `useObjectDrag` (Task 5), `DungeonMap`'s `onMoveObject(id, by)` (Task 6), and the page
  test helper `sizeMap` (Task 6).
- Produces: `ObjectLayer` props `scale?: number` and `onMove?: (id: string, by: Point) => void`.

- [ ] **Step 1: Write the failing layer tests**

In `ObjectLayer.test.tsx`, add `beforeAll` to the vitest import and `Point` to the imports:

```ts
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Point } from '../../lib/geometry'
```

and after `afterEach(cleanup)`:

```ts
beforeAll(() => {
  // jsdom implements neither method; a confirmed drag captures the pointer.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})
```

Append:

```ts
describe('Dragging a stroke', () => {
  const withId: MdtStroke = { ...line, id: 's1' }
  const press = (band: Element, to: { x: number; y: number }) => {
    fireEvent.pointerDown(band, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(band, { clientX: to.x, clientY: to.y, pointerId: 1 })
    fireEvent.pointerUp(band, { clientX: to.x, clientY: to.y, pointerId: 1 })
  }

  it('reports one move, the hand’s travel over the scale', () => {
    const moves: [string, Point][] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} onMove={(id, by) => moves.push([id, by])} />,
      { wrapper: svg },
    )
    press(container.querySelector('[data-hit]')!, { x: 140, y: 220 })
    expect(moves).toEqual([['s1', { x: 80, y: 40 }]])
  })

  it('draws the stroke where the hand has carried it until the release', () => {
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} onMove={() => {}} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    fireEvent.pointerDown(band, { clientX: 100, clientY: 200, pointerId: 1 })
    fireEvent.pointerMove(band, { clientX: 140, clientY: 220, pointerId: 1 })
    // In map pixels: the layer is inside the map's own transform.
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBe('translate(80 40)')
    fireEvent.pointerUp(band, { clientX: 140, clientY: 220, pointerId: 1 })
    expect(container.querySelector('[data-testid="stroke-0"]')!.getAttribute('transform')).toBeNull()
  })

  it('still selects on a plain click', () => {
    const picked: string[] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={(id) => picked.push(id)} onMove={() => {}} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    press(band, { x: 100, y: 200 })
    fireEvent.click(band)
    expect(picked).toEqual(['s1'])
  })

  it('does not select the stroke it just dragged', () => {
    const picked: string[] = []
    const { container } = renderEn(
      <ObjectLayer strokes={[withId]} scale={0.5} onSelect={(id) => picked.push(id)} onMove={() => {}} />,
      { wrapper: svg },
    )
    const band = container.querySelector('[data-hit]')!
    press(band, { x: 140, y: 220 })
    fireEvent.click(band)
    expect(picked).toEqual([])
  })

  it('keeps the press from the map while it can drag, and lets it through under Erase', () => {
    // Under Select the band is a handle, so the map must not start a pan under it. Under Erase it
    // only clicks, and the press reaches the map as it always has (`e2e/drawing.spec.ts`).
    const heard: string[] = []
    const mapWith = (props: Partial<React.ComponentProps<typeof ObjectLayer>>) =>
      renderEn(
        <g onPointerDown={() => heard.push('map')}>
          <ObjectLayer strokes={[withId]} scale={0.5} onSelect={() => {}} {...props} />
        </g>,
        { wrapper: svg },
      )
    const { container } = mapWith({ onMove: () => {} })
    fireEvent.pointerDown(container.querySelector('[data-hit]')!, { clientX: 100, clientY: 200, pointerId: 1 })
    expect(heard).toEqual([])
    cleanup()
    const erasing = mapWith({})
    fireEvent.pointerDown(erasing.container.querySelector('[data-hit]')!, { clientX: 100, clientY: 200, pointerId: 1 })
    expect(heard).toEqual(['map'])
  })
})
```

- [ ] **Step 2: Write the failing page test**

In `DungeonPage.test.tsx`, inside `describe('The drawing tools', ...)`, add:

```ts
  /** A stroke's points, read off its own polyline: the last one in its group. */
  const pointsOf = (stroke: Element) =>
    stroke
      .querySelector('polyline:last-of-type')!
      .getAttribute('points')!
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(',').map(Number))

  it('moves a stroke dragged under Select, and Ctrl+Z puts it back', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 100, pointerId: 1 })
    for (const x of [120, 140, 160]) fireEvent.pointerMove(surface, { clientX: x, clientY: 100, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 160, clientY: 100, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    const stroke = () => container.querySelector('[data-testid="stroke-0"]')!
    const before = pointsOf(stroke())
    const band = stroke().querySelector('[data-hit]')!
    fireEvent.pointerDown(band, { clientX: 130, clientY: 100, pointerId: 2 })
    fireEvent.pointerMove(band, { clientX: 190, clientY: 100, pointerId: 2 })
    fireEvent.pointerUp(band, { clientX: 190, clientY: 100, pointerId: 2 })

    const after = pointsOf(stroke())
    const dx = after[0][0] - before[0][0]
    expect(dx).toBeGreaterThan(0)
    after.forEach(([x, y], i) => {
      expect(x - before[i][0]).toBeCloseTo(dx, 6)
      expect(y - before[i][1]).toBeCloseTo(0, 6)
    })

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(pointsOf(stroke())).toEqual(before)
  })
```

- [ ] **Step 3: Run them to watch them fail**

Run: `npx vitest run src/components/map/ObjectLayer.test.tsx src/routes/DungeonPage.test.tsx -t "Dragging a stroke|stroke dragged" --reporter=verbose`
Expected: FAIL. `ObjectLayer` takes no `onMove`, so nothing is reported, no transform is drawn, and
the page's points do not change. The press test sees `['map']` where it expects `[]`.

- [ ] **Step 4: Give the band a drag**

In `ObjectLayer.tsx`:

```ts
import { MAP_SCALE, type Point } from '../../lib/geometry'
import type { MdtStroke } from '../../lib/mdt/objects'
import { useObjectDrag } from './useObjectDrag'
```

Props, after `onSelect`:

```ts
  /** The map's zoom, which turns the hand's travel into map pixels while a stroke is dragged. */
  scale?: number
  /**
   * Dragging a stroke, by how far in map pixels. Fires once, on release. Supplied only under the
   * select tool, beside `onSelect`: under Erase the band clicks and nothing drags.
   */
  onMove?: (id: string, by: Point) => void
```

with `scale = 1, onMove` added to the destructured parameters, then at the top of the body:

```ts
  const drag = useObjectDrag(scale, onMove)
```

In the map over strokes, after `selected`:

```ts
        // Drawn where the hand has carried it, until the release writes the move.
        const by = stroke.id != null && drag.dragging?.id === stroke.id ? drag.dragging.by : null
```

The group gains the translation:

```tsx
          <g
            key={`${testIdPrefix}-${index}`}
            data-testid={`${testIdPrefix}-${index}`}
            data-selected={selected ? 'true' : undefined}
            transform={by ? `translate(${by.x} ${by.y})` : undefined}
          >
```

The band's handlers replace its `onClick`:

```tsx
                onPointerDown={(e) => {
                  // Under Select the band is a handle: the press is the stroke's, not the map's pan.
                  // Under Erase nothing drags, and the press goes on to the map as it always has.
                  if (!onMove) return
                  e.stopPropagation()
                  drag.press(stroke.id!, e)
                }}
                onPointerMove={(e) => drag.move(stroke.id!, e)}
                onPointerUp={(e) => drag.release(stroke.id!, e)}
                onPointerCancel={(e) => drag.cancel(stroke.id!, e)}
                onClick={() => {
                  if (!drag.swallowClick()) onSelect(stroke.id!)
                }}
```

Update the layer's ABOUTME second line, which is no longer true while a band can drag:

```ts
// ABOUTME: Inert to the pointer but for a stroke's band, which Select can click or drag.
```

In `DungeonMap.tsx`, the committed layer:

```tsx
            <ObjectLayer
              strokes={objects.filter((o): o is MdtStroke => o.kind === 'stroke')}
              selectedId={selectedObjectId}
              onSelect={onSelectObject}
              scale={transform.scale}
              onMove={onMoveObject}
            />
```

- [ ] **Step 5: Run them to watch them pass**

Run: `npx vitest run src/components/map/ObjectLayer.test.tsx src/components/map/DungeonMap.test.tsx src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, no console output. Then run `npm run typecheck`. Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/components/map/ObjectLayer.tsx src/components/map/ObjectLayer.test.tsx src/components/map/DungeonMap.tsx src/routes/DungeonPage.test.tsx
git commit -m "Move a stroke, an arrow or a line by dragging it under Select" -m "Under Select a stroke's band now drags as a pin does (#92). The preview stays local, and peers see the move on release, as MDT's do. Under Erase the band still only clicks."
```

---

### Task 8: the Line tool

**Files:**
- Modify: `src/components/route/ObjectToolbar.tsx` (lines 10-22), `src/lib/i18n/en.ts` and `fr.ts`
  (after `map.toolArrow`), `src/routes/DungeonPage.tsx` (the drawing memo, lines 226-250),
  `src/components/map/NoteLayer.tsx` (the `drawingActive` comment)
- Test: `src/components/route/ObjectToolbar.test.tsx`, `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `sizeMap` and `pointsOf` in the page test (Tasks 6 and 7).
- Produces: `Tool` gains `'line'`.

- [ ] **Step 1: Write the failing tests**

In `ObjectToolbar.test.tsx`:

```ts
  it('offers every tool', () => {
    mount()
    for (const name of ['Note', 'Arrow', 'Line', 'Draw', 'Raid marker', 'Select', 'Erase']) {
      expect(screen.getByRole('button', { name })).toBeDefined()
    }
  })
```

and in `'shows the brush only under a tool that draws with it'`, after the arrow case:

```ts
    cleanup()
    mount({ tool: 'line' })
    expect(screen.getByTestId('colour-ff365c')).toBeTruthy()
```

In `DungeonPage.test.tsx`, inside `describe('The drawing tools', ...)`:

```ts
  it('draws a straight line on a drag: its two ends, and no head', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    fireEvent.click(screen.getByRole('button', { name: 'Line' }))

    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 70, clientY: 50, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 120, clientY: 80, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 120, clientY: 80, pointerId: 1 })

    const stroke = container.querySelector('[data-testid="stroke-0"]')!
    const points = pointsOf(stroke)
    expect(points).toHaveLength(2)
    expect(points.flat().every(Number.isFinite)).toBe(true)
    expect(stroke.querySelector('polygon')).toBeNull()
  })

  it('draws no line when the tool is pressed and released without moving', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    fireEvent.click(screen.getByRole('button', { name: 'Line' }))
    const surface = container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 20, clientY: 20, pointerId: 1 })
    expect(container.querySelector('[data-testid="stroke-0"]')).toBeNull()
  })
```

- [ ] **Step 2: Run them to watch them fail**

Run: `npx vitest run src/components/route/ObjectToolbar.test.tsx src/routes/DungeonPage.test.tsx -t "tool|line" --reporter=verbose`
Expected: FAIL. Testing Library finds no button named `Line`.

- [ ] **Step 3: Add the tool**

`ObjectToolbar.tsx`:

```ts
export type Tool = 'note' | 'arrow' | 'line' | 'freehand' | 'select' | 'erase' | 'marker'

const TOOLS: { tool: Tool; key: TranslationKey; glyph: string }[] = [
  { tool: 'select', key: 'map.toolSelect', glyph: '✥' },
  { tool: 'note', key: 'map.toolNote', glyph: '!' },
  { tool: 'arrow', key: 'map.toolArrow', glyph: '↗' },
  { tool: 'line', key: 'map.toolLine', glyph: '╱' },
  { tool: 'freehand', key: 'map.toolFreehand', glyph: '✎' },
  { tool: 'marker', key: 'map.toolMarker', glyph: '☠' },
  { tool: 'erase', key: 'map.toolErase', glyph: '⌫' },
]

/** The tools that draw, and so the ones the brush below the strip has anything to say about. */
const DRAWS = new Set<Tool>(['arrow', 'line', 'freehand'])
```

`en.ts`, after `'map.toolArrow': 'Arrow',`:

```ts
  'map.toolLine': 'Line',
```

`fr.ts`, after `'map.toolArrow': 'Flèche',`:

```ts
  'map.toolLine': 'Ligne',
```

`DungeonPage.tsx`: the arrow branch of the drawing memo serves the line too:

```ts
    if (tool === 'arrow' || tool === 'line') {
      const isArrow = tool === 'arrow'
      return {
        mode: 'line' as const,
        onProgress: (points: Point[]) => {
          setProgress(points)
          publishDrawing?.(points)
        },
        onCommit: (points: Point[]) => {
          // A press that never moved has no direction and no length: nothing to draw.
          if (points.length < 2) return
          actions.addObject({
            kind: 'stroke',
            points,
            sublevel: 1,
            color: colour,
            isArrow,
            // MDT's own defaults still decide `smooth` and `layer`: an arrow it wrote carries no
            // `smooth` key at all, and its line is smoothed as its pencil stroke is
            // (`Modules/Toolbar.lua:451-459`). The width is the one the brush is for.
            ...(isArrow ? MDT_ARROW_DEFAULTS : MDT_STROKE_DEFAULTS),
            size,
          })
        },
      }
    }
```

The preview below already takes MDT's stroke defaults for anything but an arrow, so it needs no
change.

`NoteLayer.tsx`, the `drawingActive` comment's first words:

```ts
  /** Whether a note, arrow, line or freehand tool wants the map's own drawing surface right now — the
```

- [ ] **Step 4: Run them to watch them pass**

Run: `npx vitest run src/components/route/ObjectToolbar.test.tsx src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, no console output. Then run `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/route/ObjectToolbar.tsx src/components/route/ObjectToolbar.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx src/components/map/NoteLayer.tsx
git commit -m "Draw straight lines, as MDT's line tool does" -m "MDT's toolbar has a line tool (#92). A line is stored as its two ends, with MDT's pencil defaults and the brush the other drawing tools use."
```

---

### Task 9: *Delete all drawings*

**Files:**
- Modify: `src/components/route/ObjectToolbar.tsx`, `src/lib/i18n/en.ts` and `fr.ts` (after
  `map.redo`), `src/routes/DungeonPage.tsx` (the `ObjectToolbar` props, around line 604)
- Test: `src/components/route/ObjectToolbar.test.tsx`, `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `actions.clearObjects()` (Task 4).
- Produces: `ObjectToolbar` props `canClearDrawings: boolean` and `onClearDrawings: () => void`.

- [ ] **Step 1: Write the failing tests**

In `ObjectToolbar.test.tsx`, the `mount` helper gains two defaults, after `onClearMarkers`:

```tsx
      canClearDrawings={false}
      onClearDrawings={() => {}}
```

and a test:

```ts
  it('deletes every drawing on request, and only when there is one', () => {
    mount()
    expect(screen.getByRole('button', { name: 'Delete all drawings' }).hasAttribute('disabled')).toBe(true)

    cleanup()
    let cleared = 0
    mount({ canClearDrawings: true, onClearDrawings: () => (cleared += 1) })
    fireEvent.click(screen.getByRole('button', { name: 'Delete all drawings' }))
    expect(cleared).toBe(1)
  })
```

In `DungeonPage.test.tsx`, inside `describe('The drawing tools', ...)`:

```ts
  it('deletes every drawing at once, and Ctrl+Z brings them all back', async () => {
    const { container } = await openEn(at('/d/murder-row/codex'))
    fireEvent.click(await screen.findByRole('link', { name: 'Route' }))
    sizeMap(container)
    const surface = () => container.querySelector('[data-testid="draw-surface"]')!
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    fireEvent.pointerDown(surface(), { clientX: 0, clientY: 0, pointerId: 1 })
    for (const x of [20, 40, 60]) fireEvent.pointerMove(surface(), { clientX: x, clientY: x / 2, pointerId: 1 })
    fireEvent.pointerUp(surface(), { clientX: 60, clientY: 30, pointerId: 1 })
    // Placed last, so it is still selected and open in the editor when everything goes.
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    fireEvent.pointerDown(surface(), { clientX: 120, clientY: 120, pointerId: 2 })
    fireEvent.pointerUp(surface(), { clientX: 120, clientY: 120, pointerId: 2 })
    expect(screen.getByLabelText('Note text')).toBeDefined()
    const counts = () => [
      container.querySelectorAll('[data-testid^="note-pin-"]').length,
      container.querySelectorAll('[data-testid^="stroke-"]').length,
    ]
    expect(counts()).toEqual([1, 1])

    fireEvent.click(screen.getByRole('button', { name: 'Delete all drawings' }))
    expect(counts()).toEqual([0, 0])
    expect(screen.getByRole('button', { name: 'Delete all drawings' }).hasAttribute('disabled')).toBe(true)
    // The selection went with the note: the column no longer edits an object that is not there.
    expect(screen.queryByLabelText('Note text')).toBeNull()

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(counts()).toEqual([1, 1])
  })
```

- [ ] **Step 2: Run them to watch them fail**

Run: `npx vitest run src/components/route/ObjectToolbar.test.tsx src/routes/DungeonPage.test.tsx -t "drawing" --reporter=verbose`
Expected: FAIL. Testing Library finds no button named `Delete all drawings`.

- [ ] **Step 3: Add the button**

`ObjectToolbar.tsx`, the ABOUTME's first line:

```ts
// ABOUTME: The route tab's tool strip: the tool, undo for objects and markers, and deleting every drawing.
```

Props, after `onClearMarkers`:

```ts
  /** Whether the route carries any object for *Delete all drawings* to remove. */
  canClearDrawings: boolean
  onClearDrawings: () => void
```

The row wraps rather than overflowing. Seven tools and three buttons, at about 30 px each with their
gaps, can exceed the 336 px the docked panel leaves them; Task 11's phone check measures it.

```tsx
      <div className="flex flex-wrap items-center gap-1">
```

In the span holding undo and redo, before undo:

```tsx
          <button
            onClick={onClearDrawings}
            disabled={!canClearDrawings}
            title={t('map.clearDrawings')}
            aria-label={t('map.clearDrawings')}
            className="rounded px-2 py-1 text-sm text-ink-300 hover:bg-ink-800 disabled:opacity-40"
          >
            🗑
          </button>
```

`en.ts`, after `'map.redo': 'Redo',`:

```ts
  'map.clearDrawings': 'Delete all drawings',
```

`fr.ts`, after `'map.redo': 'Rétablir',`:

```ts
  'map.clearDrawings': 'Supprimer tous les dessins',
```

`DungeonPage.tsx`, the `ObjectToolbar` gains, after `onClearMarkers`:

```tsx
                canClearDrawings={route.objects.length > 0}
                onClearDrawings={() => {
                  actions.clearObjects()
                  // Whatever was selected went with the rest.
                  setSelectedObject(null)
                }}
```

- [ ] **Step 4: Run them to watch them pass**

Run: `npx vitest run src/components/route/ObjectToolbar.test.tsx src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, no console output. Then run `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/route/ObjectToolbar.tsx src/components/route/ObjectToolbar.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx
git commit -m "Delete every drawing from the tool strip, undoably" -m "MDT's Delete ALL drawings, without its dialog: one undo brings everything back, for every peer (#92)."
```

---

### Task 10: end to end

**Files:**
- Create: `e2e/drawing-tools.spec.ts`

**Interfaces:**
- Consumes: `acceptInvitation`, `firstDungeonSlug`, `newParticipant`, `openSession` from
  `e2e/fixtures.ts`; the buttons `Line`, `Select`, `Delete all drawings` (Tasks 8 and 9).

- [ ] **Step 1: Write the scenarios**

```ts
// ABOUTME: The line, the move and the clear between real browsers, and out through an MDT string.
// ABOUTME: Real pointer drags, because jsdom lays the map out at zero and models no pointer capture.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, firstDungeonSlug, newParticipant, openSession } from './fixtures'

/** A real MDT export carrying notes, strokes and arrows, on its own dungeon. */
const DRAWN = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-strokes.txt', 'utf8').trim()
const DRAWN_SLUG = 'murder-row'

const strokesOn = (page: Page) => page.locator('[data-testid^="stroke-"]')
const pinsOn = (page: Page) => page.locator('[data-testid^="note-pin-"]')

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

/** The first stroke's points, in map pixels, read off its own polyline: the last one in its group. */
async function pointsOf(page: Page) {
  const points = await page.locator('[data-testid="stroke-0"] > polyline:last-of-type').getAttribute('points')
  return points!
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number)
      return { x, y }
    })
}

test('a line drawn and moved in one browser reaches the other, and leaves in the MDT string', async ({ page, browser }) => {
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Liner')
  const room = await roomOf(page)
  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, slug, room, 'Watcher')

  await page.getByRole('button', { name: 'Line', exact: true }).click()
  const box = (await page.getByTestId('draw-surface').boundingBox())!
  const start = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 }
  const end = { x: start.x + 160, y: start.y + 60 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()

  await expect(strokesOn(watcher)).toHaveCount(1)
  const drawn = await pointsOf(page)
  expect(drawn).toHaveLength(2)
  await expect.poll(() => pointsOf(watcher)).toEqual(drawn)

  // Under Select the line is a handle. Grab it where nothing sits over it: a mob drawn on top would
  // take the press instead.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  const grip = await page.evaluate(
    ({ start, end }) => {
      for (let i = 1; i < 20; i += 1) {
        const x = start.x + ((end.x - start.x) * i) / 20
        const y = start.y + ((end.y - start.y) * i) / 20
        if (document.elementFromPoint(x, y)?.hasAttribute('data-hit')) return { x, y }
      }
      return null
    },
    { start, end },
  )
  expect(grip, 'some point of the line should be free to grab').not.toBeNull()
  await page.mouse.move(grip!.x, grip!.y)
  await page.mouse.down()
  await page.mouse.move(grip!.x + 90, grip!.y + 45, { steps: 8 })
  await page.mouse.up()

  const moved = await pointsOf(page)
  expect(moved[0].x).toBeGreaterThan(drawn[0].x)
  expect(moved[1].x - drawn[1].x).toBeCloseTo(moved[0].x - drawn[0].x, 6)
  expect(moved[1].y - drawn[1].y).toBeCloseTo(moved[0].y - drawn[0].y, 6)
  await expect.poll(() => pointsOf(watcher)).toEqual(moved)

  // Out through the string, into a third browser with no session at all.
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, slug, exported)
  await expect(strokesOn(reader)).toHaveCount(1)
  // `l` keeps a tenth of MDT's unit: a point lands within half of that, about a ninth of a map pixel.
  const read = await pointsOf(reader)
  read.forEach((p, i) => {
    expect(Math.abs(p.x - moved[i].x)).toBeLessThan(0.2)
    expect(Math.abs(p.y - moved[i].y)).toBeLessThan(0.2)
  })

  await watcherContext.close()
  await readerContext.close()
})

test('Delete all drawings empties the map for the whole session and the string, and Ctrl+Z brings it back', async ({ page, browser }) => {
  await importString(page, DRAWN_SLUG, DRAWN)
  const strokes = await strokesOn(page).count()
  const pins = await pinsOn(page).count()
  expect(strokes, 'the export should carry strokes').toBeGreaterThan(0)
  expect(pins, 'the export should carry notes').toBeGreaterThan(0)

  await openSession(page, DRAWN_SLUG, 'Cleaner')
  const room = await roomOf(page)
  const watcherContext = await newParticipant(browser)
  const watcher = await watcherContext.newPage()
  await acceptInvitation(watcher, DRAWN_SLUG, room, 'Watcher')
  await expect(strokesOn(watcher)).toHaveCount(strokes)
  await expect(pinsOn(watcher)).toHaveCount(pins)

  await page.getByRole('button', { name: 'Delete all drawings', exact: true }).click()
  for (const p of [page, watcher]) {
    await expect(strokesOn(p)).toHaveCount(0)
    await expect(pinsOn(p)).toHaveCount(0)
  }

  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  const exported = await page.evaluate(() => navigator.clipboard.readText())
  const readerContext = await newParticipant(browser)
  const reader = await readerContext.newPage()
  await importString(reader, DRAWN_SLUG, exported)
  await expect(strokesOn(reader)).toHaveCount(0)
  await expect(pinsOn(reader)).toHaveCount(0)

  await page.keyboard.press('Control+z')
  for (const p of [page, watcher]) {
    await expect(strokesOn(p)).toHaveCount(strokes)
    await expect(pinsOn(p)).toHaveCount(pins)
  }

  await watcherContext.close()
  await readerContext.close()
})
```

- [ ] **Step 2: Watch each fail without the feature, then pass with it**

Prove each scenario can fail. Never stash in this repository: the stack is shared with other
sessions. Instead, comment out the `line` entry of `TOOLS` and the clear button in the working tree
with the Edit tool, run `npm run build`, then run:

`npx playwright test e2e/drawing-tools.spec.ts`

Expected: both FAIL, waiting for a button named `Line` or `Delete all drawings`. Restore the two
places with the Edit tool. `git diff src/components/route/ObjectToolbar.tsx` must be empty. Build
and run again. Expected: both PASS.

`webServer` serves the build with `vite preview`, so build before every run. Run the command in the
background: it lasts over two minutes.

- [ ] **Step 3: Commit**

```bash
git add e2e/drawing-tools.spec.ts
git commit -m "Prove the line, the move and the clear between real browsers" -m "Pointer capture on a band, the map's real scale and the round trip through a string are what jsdom cannot show."
```

---

### Task 11: docs and full verification

**Files:**
- Modify: `README.md` (section *Drawing on the map*), `.claude/skills/testing/SKILL.md` (the
  end-to-end row of the coverage table, and the spec list under *The end-to-end suite*)

- [ ] **Step 1: README**

Replace the first paragraph of *Drawing on the map* with:

```markdown
The toolbar over the map carries seven tools — *Select*, *Note*, *Arrow*, *Line*, *Draw*, *Raid marker* and
*Erase* — and draws what MDT itself draws, so everything here survives a round trip through the game.
```

Replace the paragraph that starts `*Arrow* and *Draw* take one of eight colours` with:

```markdown
*Arrow*, *Line* and *Draw* take one of eight colours and three widths; the choice is yours alone and is
not part of the route, so two people in a session each keep their own. *Line* draws straight from where you
press to where you let go. *Note* drops a pin carrying text. *Select* edits what is already there, and drag
moves a stroke, an arrow, a line or a pin; a session sees the move once you let go. *Erase* removes one
object, and *Delete all drawings* removes every stroke and note at once, everyone's in a session.
`Ctrl+Z` / `Ctrl+Shift+Z` undo and redo, a deletion of every drawing included. `Escape` drops both the
selection and the tool. Undo takes back markers and drawings only: what happens to a pull — the pull menu's
entries, *Clear pull* included, like deleting and moving a pull — is not undone.
```

- [ ] **Step 2: Testing skill**

In the coverage table's end-to-end cell, before ` — plus one smoke test that only proves the
harness loads the build`, append:

```markdown
; a line drawn in one browser reaching a second in the same session, dragged there under *Select* by a real pointer, and a third browser importing the copied MDT string with the line where it was moved; *Delete all drawings* emptying a real MDT export's map in two browsers and in the copied string, and `Ctrl+Z` bringing every drawing back in both
```

In *The end-to-end suite*, add `` `e2e/drawing-tools.spec.ts`, `` after `` `e2e/drawing.spec.ts`, ``.

- [ ] **Step 3: Full verification**

Each must pass before the next. Run the long ones in the background.

1. `npm run typecheck`: exit 0.
2. `npm test -- --reporter=verbose > <scratchpad>/unit.txt`: every file passes. Search the output for
   `stderr`, `Warning`, `act(`: no line from a test this branch touches. Lines the testing skill
   records as known are not ours to chase; any other is.
3. `npm run build`: exit 0.
4. `npm run test:e2e > <scratchpad>/e2e.txt`: every scenario passes.

- [ ] **Step 4: The phone, once**

Not a kept test: the design asks for one check, at 375 × 812 with touch, of a finger dragging a
stroke under Select. Write it as a scratch file in the git-ignored SDD workspace,
`.superpowers/sdd/2026-12-14-drawing-tools-plan/phone-drag.shots.ts`, named `*.shots.ts` so neither
Vitest nor the suite's own `testMatch` collects it, with a config beside it that reuses the suite's
servers:

```ts
// phone.config.ts
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import base from '../../../playwright.config'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../..')

export default {
  ...base,
  testDir: here,
  testMatch: '*.shots.ts',
  webServer: (Array.isArray(base.webServer) ? base.webServer : [base.webServer]).map((server) => ({ ...server, cwd: root })),
}
```

The scenario, taking the phone's drawer flow from `e2e/layout.spec.ts` (`showMap`, the `Show`
group):

1. A context with `viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true`.
2. Go to a dungeon's route. Open the tools, pick *Line*, bring the map to the front, and draw with
   a finger. Playwright's `touchscreen` only taps, so drive touch through CDP:

   ```ts
   const cdp = await page.context().newCDPSession(page)
   const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
     cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
   ```

3. Pick *Select* the same way, and drag the line with a finger from a point where
   `elementFromPoint` hits `[data-hit]`. Check that its points moved by one translation.
4. Tap the line: it is selected (`data-selected="true"`). A drag that left the click flag set would
   swallow this tap.
5. Check that the tool strip's row is no wider than its panel (`scrollWidth <= clientWidth`), and
   screenshot the strip and the map into the scratchpad.

Run it with `npx playwright test --config .superpowers/sdd/2026-12-14-drawing-tools-plan/phone.config.ts`,
after `npm run build`. Record the outcome and the screenshots' paths in the PR body.

- [ ] **Step 5: Commit the docs**

```bash
git add README.md .claude/skills/testing/SKILL.md
git commit -m "Document the line, the move and the clear" -m "The README names the new tool, the drag under Select and the clear; the testing skill names the new end-to-end scenarios."
```

- [ ] **Step 6: Pull request**

Push the branch, then open the pull request against `main`. Its body holds:

- `Closes #92`;
- what changed, by decision;
- the verification, with counts;
- the in-game steps for Damien:
  1. draw a line here, copy the string, import it in MDT;
  2. import a preset that has strokes, draw a line so the preset's objects get ids (until #106),
     move one of the preset's strokes, copy, import in MDT;
  3. delete all drawings, copy, import in MDT;
  4. each time, check that MDT shows the same drawing;
- the follow-ups not done: `updateObject` writes every field, so a colour edit at the same instant
  as a move can put the old points back;
- the line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
