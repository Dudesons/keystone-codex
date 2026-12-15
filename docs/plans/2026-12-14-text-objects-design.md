# MDT text objects kept through an edit — design

**Goal:** a text object made with MDT's Text tool keeps its style when it is moved or rewritten
here. Back in the game it is still the styled label the group placed, not a plain note pin.

**Tracks:** Dudesons/keystone-codex#57.

## What MDT does

Read in the installed 6.3.37 release. `Modules/PresetText.lua` and `Modules/PresetObjects.lua` are
identical at `ptr-12.2` (c5c9ceb), the revision the issue cites.

- **The storage.** A text object is a note with one more flag, `tx`, and five more fields, so that
  an older MDT still shows a pin (`PresetText.lua:45-50`). A plain note already carries `n`
  (`Toolbar.lua:610-611`):

  ```lua
  ---d: x,y,sublevel,shown,text,colorstring,fontSize,justifyH,background,rotation
  ---n = true, tx = true
  ```

  `d[6]` to `d[10]` hold colour, font size, alignment, background and rotation. A fresh text
  writes the first three and leaves background and rotation out (`:1432-1437`). Rotation stays
  `nil` while the text is upright (`:48`).
- **A move rewrites the position only.** Dragging a text sets `obj.d[1], obj.d[2]` and touches
  nothing else (`:1493`). *Duplicate* copies the whole table, then sets the position and `shown`
  (`CopyTable`, `:560-566`).
- **The drawing.** `DrawPresetObject` draws an object with `tx` as text, before its `n` could make
  it a pin (`PresetObjects.lua:186-192`).

## What we do today

- **Reading.** `luaToObjects` reads a text object as a plain note (`src/lib/mdt/objects.ts:97-109`)
  and draws it as a pin.
- **Left alone,** it survives the round trip byte for byte: `objectsToLua` hands back an entry
  whose object still matches what was read (`:191-199`).
- **Once moved or rewritten here,** it no longer matches. `objectsToLua` then calls `noteToLua`,
  which builds `{ n, d[1..5] }` from nothing (`:273-286`).
- **The loss.** `tx` and `d[6..10]` are dropped, so in game the label becomes a pin. That is the
  bug.

That breaks the pipeline's own rule, "never lose what we cannot edit"
(`.claude/skills/mdt-pipeline/SKILL.md`). `routeToLua` applies that rule to the whole preset by
starting from the source table. `objectsToLua` applies it only to the entries nobody touched.

## Scope

Settled with Damien while brainstorming:

- **Drawing text objects as styled text** is not part of this change. It is #112.
- **Drawing the inline icon tags** (`{rt1}`, `{spell:ID}` and the others) is not part of it
  either. It is #113, which depends on #112. The comment on #57 that listed them moved there.
- This change fixes the encoder only. Text objects stay note pins, as they are today.

## Decisions

### 1. An edited note starts from a copy of its source entry

When `objectsToLua` meets a note that claims a source entry and no longer matches it, it builds
the output from a **copy of that entry**. It overwrites only what the model holds:

| Field | Source | Why |
| --- | --- | --- |
| `d[1]`, `d[2]` | `note.at`, through `toMdtCoords`, at full precision | the position: what a move changes |
| `d[3]` | `note.sublevel` | held by the model, so written back from it |
| `d[5]` | `note.text` | what the note editor changes |

Everything else stays as MDT wrote it:

- `n` and `tx`;
- `d[4]`, `shown`;
- `d[6..10]`;
- any key we do not know.

This is MDT's own rule for a move (`PresetText.lua:1493`), and `routeToLua`'s for the whole
preset.

`d[4]` is kept, not forced to `true`. A claimed entry never has `shown == false`: `luaToObjects`
skips such an entry, so no object can claim it. Keeping the source's value is the faithful choice
in the one case left, a `nil` `shown`.

### 2. The copy is a new table, and the source is never written

The output entry is a new `Map`, and so is its `d`. `route.source` is the route's stored preset: it
is read again on every export, and `objectsToLua` recomputes "was it read" and "was it modified"
from it (`objects.ts:181-182`). Writing into it would change what the next export compares
against. A nested value we do not know is shared by reference: nothing writes to it, and the CBOR
encoder only reads.

### 3. The copy applies only to an entry read as a note

The source entry is copied only when `luaToObjects` read that same entry as a note. In any other
case, the note is built from nothing, as today:

- a note created here, with no `from`;
- a `from` naming an entry that was read as something else, or not read at all. The model should
  never produce such a `from`, and guessing at its shape is not this change's business.

### 4. Strokes stay as they are

A stroke claimed and modified is still rebuilt by `strokeToLua`. MDT's three stroke writers
(`Toolbar.lua:388`, `:456`, `:530`) write only fields the model holds:

- `size`;
- `lineFactor`, which is 1 for an arrow and 1.1 otherwise, exactly what we write;
- `sublevel`, `shown`, `colorstring`, `drawLayer` and `smooth`;
- `l` and `t`.

No stroke field is lost today. Copying its entry too would also mean deleting keys when `smooth`
turns off or an arrow stops being one, for no field loss anyone has seen. If MDT ever adds a stroke
field, this rule is where to extend.

What is lost is geometry, not a field: MDT's eraser can remove a segment from the middle of a
stroke (`PresetObjects.lua:437-446`), and `luaToObjects` flattens what is left into one polyline,
so an edited stroke gets that segment back. That predates this change and is out of scope here.

### Known limits

- **A text emptied here leaves with a blank `d[5]`.** It goes out with `tx = true` and no visible
  text. MDT itself deletes a text emptied in its editor (`PresetText.lua:457-481`,
  `CommitPresetTextEdit`), so the game draws a label too small to find. Our map still shows the
  pin, so leaving the entry out at export would drop something the user still sees. That rule
  belongs to #112, which will draw text objects.
- **Rewriting a rotated text can shift it in game.** MDT moves the anchor to compensate for the
  new size (`keepPointInPlace`, `PresetText.lua:434-444`, called at `:485`), which needs font
  metrics we do not have. An upright text is not affected: the edit keeps the alignment, so `f`,
  the alignment's anchor factor, is the same before and after. With `w`, `h` the old size and
  `w'`, `h'` the new one, the function adds `(0.5 - f)(w - w') + (f - 0.5)(w - w')` to `d[1]` and
  `(h' - h)/2 + (h - h')/2` to `d[2]`. Both are zero, because the call passes `u = f` and `v = 0`
  and `rotatePoint` is the identity at a rotation of 0 (an absent `d[10]`, or a multiple of 360).
  MDT leaves the position where it was, and so does our encoder, to the last bit of the pixel
  round trip.

## Alternatives rejected

- **Modelling the style.** We could add colour, size, alignment, background and rotation to
  `MdtNote` and the Y.js document, and write them back in `noteToLua`. The table would still be
  rebuilt from nothing, so any key we do not model would still be lost. The style would also be
  stored twice, once in the model and once in `source`. #112 may model the style to draw it; the
  encoder should still start from the copy.
- **One generic copy for every object kind.** That is decision 4's case: it costs key deletions
  for strokes, against no field lost.

## Neighbouring work

- **#106** (imported objects carry no id until an edit adopts them) touches `readRoute`,
  `withObjects` and the layers' id checks. This change touches the encoder. The only overlap is in
  testing: to move an imported note, the end-to-end test first draws a line, which adopts the
  preset's objects, as #92's in-game steps did.
- **#102 and #104** run in parallel and edit `src/lib/mdt/useRouteDoc.ts`. This change does not
  edit that file. It adds a test to `useRouteDoc.test.tsx`, so whichever pull request lands second
  merges `main` in.

## Testing

**A real export.** Damien exports one route from MDT, holding:

- **a styled text,** with a colour other than white, a size other than 12, centre alignment and a
  background;
- **a text left in the default style,** which shows the keys MDT leaves out;
- **a plain note.**

Its texts are upright, and carry neither an inline colour nor an icon tag. A unit test adds
`d[10]` to the real entries, so the copy is proved to keep a rotation, with a background and
without one. An inline colour and an icon tag are characters of `d[5]`, which is copied or
rewritten whole. The in-game check covers all three.

The export is anonymised in place by `scripts/patch-fixture-name.mjs` and committed as
`src/lib/mdt/__fixtures__/real-export-text.txt`. A hand-written `tx` entry would only test our
reading of `PresetText.lua`.

**Unit**, in `objects.test.ts`, against that fixture:

- a moved text object changes `d[1]` and `d[2]` only; every other key and field is the source's;
- a rewritten text changes `d[5]` only, its position aside, which can differ in the last bit of the
  pixel round trip and is checked to within that;
- a moved default-style text gains no key: no `d[9]`, no `d[10]`;
- a moved text keeps the rotation in `d[10]`, with a background in `d[9]`, with a null there, and
  with no `d[9]` at all. No export of ours holds a rotated text. The game writes a hole in an
  `objects` table as a null (`real-export-batch.txt`, four times), and how it writes one in a
  note's `d` is not known;
- the entries nobody touched are still handed back by reference;
- the source table is unchanged after the export;
- a moved plain note keeps `n` and its five fields;
- a created note is still `{ n, d[1..5] }` (the existing test stays).

**Codec**, in `codec.test.ts`: the fixture re-encodes to the game's own bytes. Then, in
`objects.test.ts`: an edited text object's entry, encoded to CBOR, equals the source entry's own
bytes with only the position's numbers changed. This proves the copy keeps MDT's own bytes for
every field we do not write.

**Integration**, in `useRouteDoc.test.tsx`:

1. import the fixture through `importRoute`;
2. move a text object through `moveObject`, and rewrite one through `updateObject`;
3. decode the route's exported string, and check that `tx` and `d[6..10]` are still there.

**End-to-end**, in Playwright:

1. import the fixture and draw a line;
2. under *Select*, drag the text object's pin;
3. copy the MDT string and decode it in the test, importing `decodeMdtString` from
   `src/lib/mdt/string.ts`;
4. check that the moved entry's `d[1]` and `d[2]` are both smaller than the source's (the drag
   goes left and down, and MDT's y axis points up), and that `tx` and `d[6..10]` are still the
   fixture's.

No e2e spec imports from `src/lib/` yet. The plan checks that Playwright's transform handles it.

## Documentation

- `.claude/skills/mdt-pipeline/SKILL.md`, *Never lose what we cannot edit*: an edited note starts
  from a copy of its entry, and only a note created here is synthesised.
- `.claude/skills/testing/SKILL.md`: the new fixture in the fixtures table, and the new scenario
  in the end-to-end list.
- `src/lib/mdt/__fixtures__/README.md`: what `real-export-text.txt` holds, and why it exists.

## The in-game check

The pull request body lists it. The tests prove serialisation, not acceptance by the client.

1. In MDT, build a route with three texts:
   - (a) styled and rotated, with a background, a coloured word and an icon;
   - (b) in the default style but rotated, so with no background;
   - (c) in the default style, upright.

   Export it.
2. Import that same string here. Draw a line to adopt the objects, until #106 lands. Then move (a)
   and (b), and rewrite (c).
3. Copy the MDT string and import it in MDT. Each should come back as a text with its style: (a)
   and (b) at their new place, (c) with its new words. None should be a note pin.
