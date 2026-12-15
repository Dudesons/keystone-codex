# Undoing a removal a peer edited at the same moment — design

**Goal:** undoing the removal of a note or a stroke brings it back whole, with what a peer did to it
meanwhile, and brings it back once.

**Tracks:** Dudesons/keystone-codex#120.

## What happens today

An object is a `Y.Map` in the `objects` array. Removing it deletes the map. Y.js cannot revive a
deleted map: undo inserts a copy and puts the fields back one by one. Two things go wrong.

- **The copy lacks what a peer wrote.** `redoItem` refuses to put back a field when another client's
  value sits to its right (`node_modules/yjs/src/structs/Item.js:209-222`). That value is not put back
  either: it was deleted as it arrived, by no edit of ours, so no undo step holds it. After a racing
  `moveObject` the note has no `at`; after a racing `updateObject` the object is `{ id }` alone.
- **Each peer inserts its own copy.** Two peers who remove one object at once and both undo leave two,
  with one `id` and one `from`.

Redoing an addition fails the same way, when a peer edits the object while its author has undone it.

The consequences, measured through the real hook:

- `NoteLayer` and `ObjectLayer` throw on a moved object. `LoadBoundary` stops only a load error, so
  the page goes blank for everyone in the room.
- `routeToLua` throws, so *Copy MDT string* does, and the save handler, which catches everything for a
  full storage quota, saves nothing from then on without a word.
- Two copies of an imported object claim one entry of the preset (`objectsToLua`), so the export
  carries one object fewer than the route shows.

A throwaway harness had two peers make random edits, apart then together, and stopped each run at its
first fault. Over 2,516 checks on `main`: 167 broken objects, 48 duplicates, 27 exports one object
short, each explained by a duplicate, and 2 undos that threw inside Y.js.

## Decisions

### 1. Removing hides the object; it stays in the array

A stored object carries a field, `shown`, while it is on the route. Removing it deletes the field, and
undo puts the field back. The map lives on, so a peer's edit lands in it and is there when the object
returns. Damien chose this on 2026-12-15. MDT does the same to a stroke its author undoes: it writes
`shown: false` and keeps the stroke (`objects.ts`, `luaToObjects`).

With the same harness: no fault in 32,000 checks, half of them with imports racing the edits.

Removing is *deleting* the field, not writing `false`. Two peers who remove one object at once then
delete the same item, so either of them alone can bring the object back, and both undoing leaves one.
Two racing `false` would leave a winner and a loser, and the loser could never bring the object back:
its undo would find nothing to take back and pass on to its edit before. A first prototype did that.

### 2. Adding is two transactions

`addObject` stores the object hidden, with no origin, then shows it under `OBJECT_EDIT`. Undo takes
back the second alone. In one transaction, undoing the addition would delete the map and redoing it
would be the same defect again. Adoption already splits this way (#97).

Peers receive two updates for an addition instead of one. Between the two the object is hidden.

### 3. Only the document knows about `shown`

`readRoute` skips a hidden object, and the model has no such field. The actions find an object by `id`
among those shown, so an edit of a removed object still does nothing. `undoMayDelete` lets undo delete
`shown`, the one field of an object that edits delete and set again.

### 4. The stored objects get a key of their own

They move from `objects@<tag>` (#102) to `drawings@<tag>`. A peer on a build from before this change
stores objects without `shown`. Read under the same key, they would all pass for removed: that peer's
first object edit would empty an updated host's map of the preset's drawings, and the host would save
the route without them. A test reproduces it. With two keys, neither build reads the other's objects.

## What it costs

A removed drawing stays in the shared document until an import or a reset drops the array. Before, only
the peer who removed it kept it, for undo, and the others and the relay forgot it. A hundred strokes of
a hundred points, drawn and erased, weigh 260 kB, about 2.6 kB each. The relay accepts messages of
32 MiB, some twelve thousand such strokes. Nothing reaches storage or the MDT string.

## Rejected

- **Repair the undo step** when a peer's late edit arrives, so that undo puts our own values back over
  it. It is a smaller change, but it rests on Y.js's delete sets, loses the peer's edit, and leaves the
  duplicates. The harness still found 70 broken objects in 2,807 checks. The peer's value cannot be
  saved that way: a peer who hears of the removal before sending its edit has already had the value
  garbage-collected.
- **Skip an incomplete object** when reading. Nothing breaks, but the drawing is lost and undo appears
  to do nothing.
- **Wait for Y.js.** Reviving a deleted container has open issues there (yjs/yjs#642, yjs/yjs#809,
  yjs/yjs#858, yjs/yjs#864), none released as of 13.6.33.

## What stays as it is

- **Mixed builds.** As in #102, a peer still on the previous build and an updated one do not see each
  other's object edits until the older tab reloads. Nothing stored needs migrating.
- **An undo with nothing to take back passes to the edit before it**, as Y.js does. It is the rule
  `2026-12-14-drawing-tools-design.md` accepts, and this change adds two cases to it, where undo left
  a duplicate before. A and B remove one object at once, and A brings it back: B's undo then takes back
  B's edit before the removal. Or both bring it back at once, and Y.js keeps B's `shown`: if A had
  added the object, A's next undo cannot take it off and takes back A's edit before. Either way an
  older drawing can go, and *Redo* brings it back.
- **Undoing an edit of an object a peer has removed changes nothing on screen.** The edit is taken back
  in the hidden object, and shows if the object returns. A note's text is one step per keystroke, so
  several presses in a row can look idle.
- **Markers and pulls.** A marker is a key with no fields of its own, and pulls are outside undo.

## Testing

- **Y.js, `src/lib/mdt/useRouteDoc.test.tsx`**, through `editAtOnce`: a removal against a peer's move and
  a peer's edit, of a note and of a stroke; a clear against a move; a redone addition against a move; the
  route still saved afterwards; two removals undone by both peers, one after the other and at once, and
  by either one; a preset whose objects a peer stores without `shown`. On one peer: a
  removal undone and redone twice, an addition undone after its removal was, and an edit of a removed
  object.
- **End-to-end, `e2e/drawing-tools.spec.ts`**: a line one browser deletes while the other drags it,
  both held at the relay with `gateRelay`, comes back on `Ctrl+Z` where it was dragged, in both.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/useRouteDoc.ts` | `SHOWN`, `DRAWINGS`, `show`, `shownObjects`, `findObject`; their use in the reads, the object actions and `undoMayDelete` |
| `src/lib/mdt/useRouteDoc.test.tsx` | the cases above |
| `e2e/drawing-tools.spec.ts` | the scenario, and two helpers it shares with the one before |
| `e2e/fixtures.ts` | `gateRelay`'s comment: it must be called before the page first loads |
| `.claude/skills/testing/SKILL.md` | the new scenario |
| `docs/plans/2026-08-18-mdt-object-editing-design.md`, `docs/plans/2026-12-14-drawing-tools-design.md`, `docs/plans/2026-12-14-import-race-design.md` | amendments naming #120 |
