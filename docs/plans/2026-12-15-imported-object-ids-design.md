# An imported object's id, before and after adoption — design

**Goal:** the first thing a reader does on an imported route can be to select, move, recolour or erase
one of its strokes, notes or texts.

**Tracks:** Dudesons/keystone-codex#106.

## What happens today

Until the first object edit, `readRoute` derives `route.objects` from `source`, and a derived object
has no `id`. Adoption mints the ids, as `${clientID}:${n}`. The map's three layers act on an object
through its id, so they ignore one that has none: a click, a drag or the eraser does nothing until
another edit, such as drawing a line, adopts the preset.

## Decisions

### 1. The id comes from the entry and the `source` it was read from

An imported object's id is `${from}@${sourceTag}`: the key of its entry in the preset's `objects`
table, then the tag #102 gave to each `source` (`2026-12-14-import-race-design.md`). One function,
`presetObjects`, reads the preset's objects with their ids. `readRouteObjects` calls it while nothing is
adopted, and adoption stores what it returns. The two cannot disagree.

What this relies on, checked in the code:

- **One entry, one id.** `luaToObjects` returns at most one object for each key of the table.
- **Each import has its own ids.** The tag is the Y.js id of the item that holds `source`, and every
  `set` creates an item: importing the same string again changes it. Another route is another
  document, whose client id is drawn at random. A selection held over an import therefore names
  nothing, which was the issue's worry about `source:${from}`.
- **The id does not change while the preset is there.** The item that holds `source` keeps its Y.js id
  until another `set` replaces it. Y.js merges neighbouring items only when both are live or both
  deleted, and the item before the current one is always deleted.
- **Every peer reads the same ids.** `source` and its item are replicated. Two peers who adopt at once
  store the same ids, so whichever array Y.js keeps, a selection made before the merge still names its
  object.
- **No clash with an object made here.** `nextObjectId` gives two numbers and a colon, and never an `@`.

The id still never reaches an MDT string: the encoder does not read it.

### 2. An action that names nothing writes nothing

`updateObject`, `removeObject` and `moveObject` used to adopt first, then look for the object. With an id
that names nothing, such as `Delete` pressed on a selection held over an import, they adopted the new
preset for no edit. That breaks the promise that only an edit adopts, and the array could compete with the
one a peer's real first edit creates at that moment. They now look for the object first, as the route shows
it, and adopt only when it is there. `clearObjects` and the marker actions already did.

## What stays as it is

- **Adoption is still lazy.** Importing, displaying and selecting write nothing.
- **It still happens outside undo**, so undoing the first edit takes back that edit alone.
- **Two first edits at once, on one `source`.** One is lost, as decision 1 of
  `2026-08-18-mdt-object-editing-design.md` records. More gestures can now be that first edit.
- **A stroke dragged across itself at the map's first zoom does not move**, imported or drawn here. Its
  handle is then about 4 px wide, and `useObjectDrag` captures the pointer only after 4 px of travel,
  from a move the handle hears. That is another defect, measured here and left alone. The end-to-end
  scenario zooms in first.
- **Mixed builds.** A tab on the previous build stores ids of the old form, which are read as they are. A
  selection made here before such a tab adopts is dropped when it does. Nothing needs migrating.

## Rejected

- **`source:${from}`**, the issue's first idea: the ids repeat from one import to the next.
- **Adopting on a selection.** Reading a note would write to the document, for everyone in the session.
- **Letting the layers name an object by `from`.** Each action and the page's selection would carry two
  kinds of name, and a created object has no `from`.

## Testing

- **Y.js, `src/lib/mdt/useRouteDoc.test.tsx`:**
  - the ids before and after the first edit, on both peers, and after a reload;
  - moving, rewriting, recolouring and removing an imported object as the first edit, and its undo;
  - two peers acting at once on ids they read before either had adopted;
  - an id held over a second import, the same string included: it names nothing and writes nothing.
  - Tests that took a missing `id` as the sign that nothing was adopted now read the keys of a bare
    document in the room, which shows it directly.
- **Components:** `DungeonPage` on real exports. The first action selects, recolours, drags, deletes or
  erases a stroke, a note and a text. A selection writes nothing, outlives a peer's adopting edit, and
  goes with an import.
- **End-to-end, `e2e/drawing-tools.spec.ts`:** a real export is imported, one stroke dragged and one note
  erased, with no edit before. The copied string carries the move, lacks the note, and keeps every other
  entry as MDT wrote it. `e2e/text-objects.spec.ts` no longer draws a line before it touches a text.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/useRouteDoc.ts` | `presetObjects`, used by the read and by adoption; `withObject`, used by the three actions that name an object |
| `src/components/map/{ObjectLayer,NoteLayer,TextLayer}.tsx` | comments: what has no id now is a preview, not an imported object |
| the tests above, `.claude/skills/testing/SKILL.md` | the cases above |
| `docs/plans/2026-08-18-mdt-object-editing-design.md` | amendments to decisions 9 and 10 |
