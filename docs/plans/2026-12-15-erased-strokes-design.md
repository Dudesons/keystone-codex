# A stroke partly erased in MDT — design

**Goal:** a stroke whose middle was rubbed out in MDT shows its gaps here, and keeps exactly its pieces
once it has been moved or recoloured and exported.

**Tracks:** Dudesons/keystone-codex#114.

## What MDT does

Read at `ptr-12.2`, in `Modules/PresetObjects.lua` unless another file is named.

- **A stroke is a list of segments.** `l` holds four numbers for each, and `DrawPresetObject` draws every
  group of four on its own (`:201-230`). With `smooth`, it adds a circle at both ends of each segment.
- **The eraser removes one segment**, its four numbers, from wherever they stand (`:437-446`). A gap is
  therefore a segment that does not start where the one before it ended. Nothing else marks it.
- **The mover shifts every coordinate** of `l` (`:133-151`), so the gaps travel with the stroke.
- **An object is picked by what it draws.** The mover and the eraser take the topmost texture under the
  cursor (`:391-406`), and an erased segment has none. Through a gap, they reach what lies beneath.
- **An arrow is one segment** and an angle, `t` (`Modules/Toolbar.lua:387-418`). The head is drawn on the
  last point `l` holds (`:232-236`). Erasing the segment empties `l`, and MDT then deletes the object
  (`:237-246`). The pencil and the line are the only tools that write several segments.
- **The line tool can end on a segment of no length** (`Toolbar.lua:491-507`): it cuts the line into
  equal parts, then adds one last segment up to the end point. When the parts already reach it, as they do
  for a line shorter than half a brush, that segment starts and ends there. With the one before it erased,
  it is a piece by itself, a dot.

## What we do today

`luaToObjects` flattens `l` into `points` and drops a point that repeats the one before. The two sides of a
gap become two consecutive points, and nothing says the pen was lifted between them. `ObjectLayer` draws a
line there, and `strokeToLua` writes a segment there.

`real-export-icons.txt`, exported from the game, holds such a stroke: 41 segments, with a gap before the
segments 21 and 22, counted from 0. Moved here, it goes out with 43. A check of every stroke in the five
other exports found no gap, so no existing fixture changes.

## Decisions

### 1. `points` stays, and `breaks` says where the pen was lifted

```ts
export interface MdtStroke {
  points: Point[]
  /** Indices in `points`, ascending, each the first point of a new piece. Absent in one piece. */
  breaks?: number[]
}
```

The export's stroke reads as 44 points and `breaks: [22, 24]`: 22 points, then 2, then 20. A stroke in
one piece has no `breaks`, so it is the object it was before this change, field for field.

`strokePieces(stroke)` gives the pieces as lists of points. The map and the encoder both draw from it.

- **A move needs no change.** `moveObject` writes `points` alone, and a translation changes no index.
  A colour or a size is written with the whole object, `breaks` included.
- **Other browsers need no change.** Adoption stores an object field by field, so `breaks` reaches the
  document and every peer as the plain array it is.
- **A browser still on the previous version** keeps reading `points`, which hold what they always have. It
  draws the stroke joined, as it did, and its edits leave `breaks` alone.

Rejected:

- **A list of runs in place of `points`.** The previous version would throw on it, in a session that mixes
  the two, and every reader of `points` would change, for strokes that have no gap too.
- **A marker inside `points`**, a `null` between two runs. The same throw, and a point that is not one.
- **One object per piece.** The entry and the object would no longer pair up: `from` and the id (#106) both
  name one object per entry. A click would move a third of the stroke.
- **Reading the gaps back from `source` on export.** The map needs them too, and would need the preset's
  table beside each object.

### 2. `l` is read by segments

`luaToObjects` walks `l` four numbers at a time, as MDT does. A segment that starts where the last one ended
adds one point; any other starts a piece. The comparison is exact: MDT writes the shared point twice from
one value, and its mover shifts both by the same amount.

A segment with no length is not drawn on its own. When a whole piece is such a segment, the piece is one
point, and `strokePieces` gives it as that point twice, the form a lone dot already has.

Two shapes MDT never writes are read differently than before. Numbers left over after the last group of
four are ignored, where two of them used to make a point. A segment with a coordinate that is no number is
skipped, and leaves a gap, where its neighbours used to be joined.

### 3. An edited stroke is written piece by piece

`strokeToLua` writes each piece's segments, and none between two pieces. A piece whose points all round to
one place is written as a dot, as a whole stroke is today, so no piece is lost.

`sameObject` ignores `breaks`, as it ignores a text's style: nothing here edits them. Comparing them would
do harm. A stroke that a browser on the previous version adopted carries none, and it would go out joined
although nobody touched it.

### 4. Nothing answers the pointer over a gap

Each piece has its own line, its own halo when the stroke is selected, and its own band under *Select* and
*Erase*. Over a gap there is no band, so a press there reaches the mob, the note or the other stroke
beneath, as it does in MDT. The reader grabs what they see.

Every band carries the same object, so a press on any piece selects, drags or erases the whole stroke.

A dot's band has round caps, because a line of no length has no area without them. MDT picks a dot too, by
the circles it draws there (`:223-227`). The other bands keep square caps: round ones would add 8 pixels
at each end and close the second gap of the real export. A stroke that is nothing but a dot goes by the
same rule, so it can be clicked now, where it could not before.

### 5. An arrow's head stays where it is

MDT's arrows have one segment, so erasing it removes the arrow, and the string that leaves MDT has none. A
`l` found empty is skipped here and handed back as it came, as before. Only a string written by hand can
hold an arrow of several segments. With its last one gone, the head sits on the last point left, as in MDT,
and points along the segment that ends there, or across the gap when the last piece is a dot. Nothing
changes in `arrowHead` or `arrowAngle`.

## Known limits

- **In a session with a browser on the previous version,** a stroke that browser adopted has no `breaks`:
  it shows joined for everybody, and goes out joined once moved. Untouched, it goes out as it came.
- **In the same session, a stroke whose `l` is not whole segments,** which MDT never writes, can go out
  rewritten although nobody moved it: the previous version read one point more from the numbers left over.
- **A stroke already moved here and exported before this change** holds the joining segments for good. They
  are segments like any other.

## Testing

- **Unit, `objects.test.ts`**, on the real export: the three pieces and where they start; moved, the same
  segments shifted; recoloured, the same `l`, value for value; untouched, the entry itself. No break in any
  other fixture. On copies of the real entry with more segments erased, as MDT's eraser would: the first,
  the last, every other one. On small tables: a dot as a piece, at the end and in the middle; leftover
  numbers; a coordinate that is no number; a stroke without `breaks` going out untouched.
- **Component, `ObjectLayer.test.tsx`**: a line, a halo and a band for each piece, none across a gap; any
  band selects and drags the whole stroke; a dot drawn as one, with a band that can be hit; one line for a
  stroke in one piece.
- **Y.js, `useRouteDoc.test.tsx`**: a guest reads the pieces, before and after a move and a colour change,
  and undo gives back the stroke as it came.
- **End to end, `drawing-tools.spec.ts`**: the real export imported, its gaps seen on the map and open to
  the pointer, the stroke dragged by its middle piece, and the copied string holding the same segments,
  shifted. On a copy of it, a stroke dragged by a piece that is a dot.
- **In the game, by Damien.** The steps are in the pull request.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/objects.ts` | `breaks`, `strokePieces`, the reading by segments, the writing by pieces |
| `src/components/map/ObjectLayer.tsx` | a line, a halo and a band for each piece |
| `src/lib/mdt/__fixtures__/real-export-icons.txt` | the real export, the same file as pull request 127's |
| the four test files above | the cases above |
| `README.md`, `src/lib/mdt/__fixtures__/README.md`, `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/testing/SKILL.md` | what a partly erased stroke does, and what tests it |
