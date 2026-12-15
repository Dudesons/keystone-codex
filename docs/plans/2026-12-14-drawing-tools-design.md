# Straight lines, moving strokes and clearing drawings — design

**Goal:** the route editor draws straight lines, moves any drawn object, and deletes every
drawing at once, as MDT's toolbar does: live for every peer in a session, undoable without ever
taking back a peer's edit, and in a string MDT reads back the same way.

**Tracks:** Dudesons/keystone-codex#92.

## What MDT does

Read at `ptr-12.2` (c5c9ceb), in the read-only clone.

- **The toolbar** holds pencil, line, arrow, text, note, mover and eraser
  (`Modules/Toolbar.lua:21-32`), then *Delete ALL drawings* (`Toolbar.lua:114`).
- **Line.** `StartLineDrawing` builds the object a pencil stroke has: `d = { brushSize, 1.1,
  sublevel, true, colour, drawLayer, true }`, so smoothed, with a draw layer that starts at -8
  (`Toolbar.lua:451-459`). On release, `StopLineDrawing` cuts the line into segments about half a
  brush size long and stores each in `l` (`Toolbar.lua:489-507`). MDT's eraser removes one segment
  at a time (`Modules/PresetObjects.lua:442`), so the cut lets it rub out part of a line.
- **Mover.** `StartMovingObject` picks the topmost object under the cursor and drags its textures
  while the hand moves (`PresetObjects.lua:335-357`). `StopMovingObject` then shifts every
  coordinate of `l` by the offset, once (`PresetObjects.lua:378-388`, via
  `UpdatePresetObjectOffsets`, `:133-151`), rounded to a tenth (`:136-137`). In a live session the
  offset goes to the peers once, on release (`Modules/LiveSession.lua:155-164`).
- **Undo** hides the last shown object (`d[4] = false`) and redo shows the first hidden one
  (`PresetObjects.lua:276-332`). A move cannot be undone.
- **Delete ALL drawings** asks first, and says *This cannot be undone* (`Toolbar.lua:115-121`,
  `Locales/enUS.lua:956`). It deletes every object whose `d[3]` is the floor on screen
  (`PresetObjects.lua:260-273`). A note carries its floor in `d[3]` too (`Toolbar.lua:610`), so
  notes go with the strokes. In a live session every peer receives `deletePresetObjects` and
  deletes its own copy, everyone's drawings included (`Toolbar.lua:120`,
  `Modules/Transmission.lua:299`).

## What we do today

- The tools are Select, Note, Arrow, Draw, Raid marker and Erase, with undo and redo
  (`src/components/route/ObjectToolbar.tsx:12-19`).
- `DrawSurface` already has a `'line'` gesture, which the arrow uses: two points, the second
  wherever the hand is (`src/components/map/DrawSurface.tsx:70-72`).
- A straight line imported from MDT is drawn, because it is an ordinary stroke, but no tool draws
  one.
- Select moves notes only. The map's `onMoveObject` ignores anything else
  (`src/routes/DungeonPage.tsx:673-680`). A dropped note lands with its pin's top-left corner on
  the release point, not where the hand carried it (`src/components/map/NoteLayer.tsx:144-148`).
- A stroke is hittable only while Select or Erase is up, through an invisible band under it
  (`src/components/map/ObjectLayer.tsx:96-110`). A click on it selects or erases. It cannot be
  dragged.
- Nothing deletes every drawing at once.

## Decisions

Damien chose each of decisions 2, 3, 5 and 6 over the alternatives listed with it, and chose to
close the undo hole of decision 7 here rather than in an issue of its own.

### 1. A line tool

`ObjectToolbar` gains `line`, between Arrow and Draw. It mounts `DrawSurface` in `'line'` mode,
as the arrow does, and on release adds:

```ts
{ kind: 'stroke', points: [start, end], sublevel: 1, color, isArrow: false, ...MDT_STROKE_DEFAULTS, size }
```

`MDT_STROKE_DEFAULTS` (`smooth: true`, `layer: -8`) is what MDT's line writes, and `strokeToLua`
already writes MDT's `lineFactor` of 1.1 for any stroke that is not an arrow
(`src/lib/mdt/objects.ts:283`). The brush shows under Line, as it does under Arrow and Draw. A press
that never moved adds nothing, as for the arrow. The line in progress reaches the peers the way
every other gesture does, on awareness.

### 2. A line is two points

A line is stored as its two ends. It exports as one segment, which MDT draws exactly as its own
line. The one difference is MDT's eraser, which removes the whole line rather than part of it. Our
own eraser removes whole objects either way.

Rejected: **cutting the line as MDT does.** Collinear points spaced at half a brush size would give
`l` MDT's shape, for a gain that appears only in MDT's eraser.

### 3. Select moves every object, by a translation

Rejected: **a separate Move tool**, as MDT's mover. Select already moves notes, and two tools for
one gesture is one too many.

- **One gesture for pins and strokes.** The drag in `NoteLayer` moves into a small hook both layers
  share, `useObjectDrag` (`src/components/map/useObjectDrag.ts`): a left press stops the map's pan, travel past 4 px confirms a drag and captures the
  pointer, and the release reports a translation and swallows the `click` that follows it.
  `NoteLayer` uses it on a pin; `ObjectLayer` on a stroke's band.
  **The pointer is captured from the press** (amended on 2026-12-15). Captured at 4 px, it was already
  off the object in three cases, and nothing moved: a stroke dragged across itself at the zoom the map
  opens at, where its band is 4.3 px wide on screen; a pin or a text taken by its edge; and any object
  under a fast hand. The press captures it on the element it landed on, and the drag, once
  confirmed, on the object. A click goes to what holds the pointer, so captured on the object from the
  press, a click on a note's open words would have selected the note.
- **A translation, in map pixels.** The release reports `(release − press) / transform.scale`. A
  note then follows the hand, instead of snapping its pin's corner to the release point.
  `ObjectLayer` needs `transform.scale` for the division, and takes it as a prop.
- **The preview is local.** While the hand moves, the stroke, its halo and its band are drawn
  translated, and so is a pin. The peers see the move once, on release, as MDT's peers do.
- **Erase is unchanged.** Under Erase a press on a band or a pin still erases, and nothing drags.

Rejected: **`updateObject` with a translated copy.** It writes every field of the object
(`src/lib/mdt/useRouteDoc.ts:934-936`), and each field of a `Y.Map` is last-writer-wins. A move
landing at the same moment as a peer's colour change could therefore put the old colour back. The
copy would also come from React state, which can lag behind the document.

### 4. `moveObject(id, by)` writes one field

`RouteActions` gains `moveObject(id, by)`. In one transaction under `OBJECT_EDIT`, it reads the
stored object and writes back `points` for a stroke or `at` for a note, translated by `by`, and
nothing else. The translation itself is a pure function in `objects.ts`. A zero translation writes
nothing. `DungeonMap`'s `onMoveObject` becomes `(id, by)`, and `DungeonPage` passes
`actions.moveObject` under Select only.

**Export.** A moved object no longer equals what `luaToObjects` read from the preset, so
`objectsToLua` synthesises it (`objects.ts:195`), with `l` at one decimal as for any edit. An
arrow's `t` is recomputed from its points (`objects.ts:337-341`), and a translation leaves the
angle as it was. MDT rounds its offset to a tenth; we round each point. They differ by at most
0.05 of a unit, which nothing can see.

### 5. *Delete all drawings*: every peer's, undoable, no dialog

A button beside undo and redo calls a new action, `clearObjects()`. It is disabled while the route
carries no object.

- **Everyone's objects**, as in MDT. The alternative, only your own, needs an author on every
  object. The id does not carry one: `${clientID}:${n}` changes clientID on a reload and when a
  guest joins, and the preset's adopted objects belong to nobody.
- **One undo step, no dialog.** `clearObjects` goes through `withObjects`: the adoption outside
  undo, then the deletion under `OBJECT_EDIT`. `Ctrl+Z` brings every object back, for every peer.
  This follows *Clear all markers* (`docs/plans/2026-12-14-raid-markers-design.md`, decision 4).
  In a session only the person who cleared can undo it, since a peer's undo never reaches
  someone else's edit. Damien accepted that over a confirmation in a session, or always.
- **A route with no object writes nothing**: no adoption, no undo step, as `clearMarkers` does.
- **The selection drops** if the selected object goes.

### 6. What clearing removes: everything we show, on every floor

Every object the map draws goes: strokes, arrows, lines and notes. We draw every floor flattened
onto the first until #19, so every floor is on screen and every floor is cleared. When #19 shows
one floor at a time, clearing narrows to the floor shown, as MDT's does.

What we do not read stays in the export: MDT's text boxes until #57 reads them, and strokes hidden
by an undo in MDT (`d[4] = false`, skipped at `objects.ts:93`, re-emitted at `objects.ts:198`).
This is `clearMarkers`'s rule (`useRouteDoc.ts:369-372`): we do not delete what we cannot show.
One consequence: after our clear, MDT's redo can show again a stroke MDT had hidden.

Rejected:

- **Dropping what we do not read too**, which matches MDT's wipe. It needs a flag in the document
  telling the export to skip the source's unread entries, for entries #57 will read anyway.
- **Strokes only, notes kept.** MDT deletes notes with the strokes.

### 7. Undo and sessions

Each line, move and clear is one undo step, in the stack objects and markers already share. Redo
reapplies it.

- **Undoing a move leaves a peer's later move alone.** Undo restores a `Y.Map` key only while no
  other client has written it since: Yjs refuses the restore as a conflict
  (`node_modules/yjs/src/structs/Item.js:209-221`).
- **Undoing a clear brings back what the clear deleted, and only that.** A stroke a peer draws
  during or after the clear stays through the undo, and through a redo of the clear.
- **A peer's colour change survives a move**, because a move writes `points` or `at` alone.
- **Undo never empties an object's field.** When two peers set one key of a `Y.Map` at the same
  instant, the losing value is deleted as the two merge. If the winner then undoes, Yjs deletes the
  winning value and refuses to restore the one before it, because the loser stands in the way
  (`Item.js:209-221`): the key is left with no value on both peers. For a move that is a stroke
  with no `points`, which the map and the export cannot draw. A probe on a real `Y.Doc` showed it,
  and showed the same hole in `updateObject`, which writes every field. The `UndoManager` therefore
  takes a `deleteFilter` (`node_modules/yjs/src/utils/UndoManager.js:106`) that refuses one
  deletion: a field of a stored object that overwrote an earlier value and is still the field's
  value. Undo puts earlier values back before it deletes anything (`UndoManager.js:99-109`), so it
  reaches that case only when Yjs could not put the earlier value back, and the filter keeps the
  winner's value instead of nothing. A field an edit created from nothing still goes on undo. The
  filter rests on one assumption: no tracked edit deletes an object's key and then sets it again. A
  key set again after a delete would have an earlier item to its left while being current, so the
  filter would keep it on undo. Today `updateObject` deletes absent keys, but no UI path changes an
  object's set of keys. The one field edits do delete and set again, `shown`, is exempt from the
  filter (amended on 2026-12-15, #120).
- **Markers keep Yjs's own undo.** A marker key with no value is a mob with no marker, a state any
  route can be in, so the same race there removes the mob's marker and breaks nothing. The filter
  stays off markers for a reason a second probe showed: applied to every key, it also keeps a value
  set again after its key was deleted. A marker set after *None* or *Clear all markers* could then
  no longer be undone.
- **An undo with nothing to take back passes to the edit before it.** Yjs pops stack items until
  one changes something (`UndoManager.js:63-111`). When a peer's edit makes mine impossible to take
  back, one `Ctrl+Z` therefore takes back my previous edit. This was already true of every object
  and marker edit, and stays true.
- **The accepted cost.** A peer who moves an object at the same instant as a clear loses that
  move, since the clear deletes the object. It is the family `mergePull` already records
  (`useRouteDoc.ts:789-793`): a peer deleting what someone else is editing. Undoing the clear did
  more than lose the move: it brought the object back with no place at all. A clear now hides the
  objects, and undoing it brings the moved one back where the peer put it (amended on 2026-12-15,
  #120: `2026-12-15-undo-removal-design.md`).

### 8. Words

The tool and the button take MDT's own words, from its English and French locales
(`Locales/enUS.lua:165`, `:199`; `Locales/frFR.lua:169`, `:203`), without MDT's capitals.

| Key | English | French |
| --- | --- | --- |
| `map.toolLine` | Line | Ligne |
| `map.clearDrawings` | Delete all drawings | Supprimer tous les dessins |

The glyphs follow the strip's: `╱` for the line, `🗑` for the button.

## Out of scope

- Text boxes: #57.
- Floors: #19.
- Selecting, moving or erasing an imported object before any edit has adopted the preset's
  objects: #106. Until then an imported object has no id, and no gesture can name it.
- A peer seeing a move while it is dragged. MDT shows none either.
- Selecting several objects, or moving several at once.

## Testing

- **Unit, `src/lib/mdt/objects.test.ts`.** Translating a stroke and a note. A preset stroke moved
  is synthesised on export, every point shifted, and a moved arrow keeps its angle.
- **Y.js, `src/lib/mdt/useRouteDoc.test.tsx`.** The concurrency cases pause the peers, so that the
  edits are truly concurrent.
  - `moveObject` writes `points` or `at` alone, and one undo takes it back.
  - `clearObjects` adopts then deletes; it writes nothing on an empty route; one undo brings
    everything back.
  - A move and a clear reach a peer.
  - Undo never takes back a peer's edit: a peer's move over mine, a stroke a peer draws during and
    after a clear, then the clear undone and redone.
  - A peer's colour change survives a concurrent move.
  - Two peers moving one stroke at once, then the winner undoing, leaves the stroke drawable on
    both; the same for two note edits at once.
  - A solo move still undoes and redoes, an edit that added a key still loses it on undo, and a
    marker set after *None* still comes off in one undo.
- **Components, jsdom.**
  - `ObjectToolbar`: the Line tool, the brush under it, and the clear button disabled with nothing
    to clear.
  - The shared drag: the threshold, the translation divided by the scale, the click swallowed.
  - `ObjectLayer`: dragging a band reports the translation and draws the stroke translated
    meanwhile.
  - `NoteLayer`: a drag reports a translation.
  - `DungeonPage`: a line drawn, a stroke dragged under Select, and every object cleared.
- **End-to-end.** A line, a moved stroke and a clear made in one browser reach a second in the same
  session. A third browser imports the copied string and shows the same map.
- **A phone, once, in headless Playwright.** At 375 × 812 with touch, a finger drags a stroke under
  Select. The built-in browser serves the main checkout rather than this worktree, so it cannot
  check this branch.
- **In the game, by Damien.** The steps go in the pull request: a line drawn here, a preset's stroke
  moved here, and a cleared map, each exported and imported into MDT. Until #106, moving a preset's
  stroke needs an edit first, such as drawing a line, so that the preset's objects carry ids.
- **Docs.** The README's *Drawing on the map* names the line, the move and the clear. The testing
  skill names the new end-to-end scenario.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/objects.ts` | the pure translation |
| `src/lib/mdt/useRouteDoc.ts` | `moveObject`, `clearObjects`, the `UndoManager`'s `deleteFilter` |
| `src/components/map/useObjectDrag.ts` (new) | the drag gesture shared by pins and bands |
| `src/components/map/NoteLayer.tsx` | the shared drag, reporting a translation |
| `src/components/map/ObjectLayer.tsx` | the drag on a band, the translated preview, `scale` |
| `src/components/map/DungeonMap.tsx` | `onMoveObject(id, by)`, the scale to `ObjectLayer` |
| `src/components/route/ObjectToolbar.tsx` | the `line` tool, the clear button |
| `src/routes/DungeonPage.tsx` | the line gesture, `moveObject`, `clearObjects` |
| `src/lib/i18n/en.ts`, `fr.ts` | the keys of decision 8 |
| `e2e/` | the end-to-end scenario |
| `README.md`, `.claude/skills/testing/SKILL.md` | docs |
