# MDT text objects drawn as styled text — design

**Goal:** a text object made with MDT's Text tool shows on the map here as it does in game: the
same words, colour, size, alignment, background and rotation, lying on the map instead of hiding
behind a note pin.

**Tracks:** Dudesons/keystone-codex#112. It follows #57 (PR #115), which made an edited text keep
its style in the exported string.

## What MDT does

Read at `ptr-12.2`, in `Modules/PresetText.lua` unless another file is named.

- **The style** sits in the note's own table, beside `tx = true` (`:45-50`):

  | Field | Holds | Read as |
  | --- | --- | --- |
  | `d[6]` | colour, `rrggbb` | `ffffff` when it is not a colour (`:59-63`) |
  | `d[7]` | font size | 12 when absent, clamped to 6–48 (`:10-12`, `:55-57`) |
  | `d[8]` | `LEFT`, `CENTER` or `RIGHT` | `LEFT` otherwise (`:65-69`) |
  | `d[9]` | background | only `true` counts (`:71-73`) |
  | `d[10]` | degrees, counter-clockwise | 0 unless within ±360, then modulo 360 (`:76-81`) |

- **The anchor.** `d[1], d[2]` is the top of the *upright* text, on its aligned side: its left end,
  its middle or its right end (`:47`, `:51-53`). Padding and background lie outside that point
  (`:1741-1742`).
- **The layout** (`layoutTextFrame`, `:1708-1748`). The box is the text plus a padding of 2 units,
  or 3 with a background. The background is black at 60 % (`:1587`). The whole box turns around its
  centre. Nothing wraps: a line ends only where the text holds a line break.
- **The font** is the one MDT ships, Archivo Narrow Bold (`MythicDungeonTools_UI/Kit/Fonts.lua:14`),
  outlined, with a one-unit black shadow (`:175`, `:1602-1603`). Its height is the size times the
  map's scale, so the text zooms with the map.
- **Inline colours.** `|cAARRGGBB` colours what follows until `|r`, and the alpha is ignored
  (`parseRichText`, `:91-125`). The game's edit box stores a typed pipe as `||`.
- **The stacking.** Texts draw above the enemies and the pull outlines, but take the mouse *below*
  the enemies (`:1572-1583`). A text answers the mouse with no tool, and with the text, mover and
  eraser tools (`:257-259`).
- **An emptied text is deleted** when its editor closes (`:457-481`). A text of colour codes and
  spaces alone counts as empty (`hasVisibleText`, `:167-172`).

## What we do today

`luaToObjects` reads a text object as a plain note, so `NoteLayer` draws a pin. The style is not in
the model. `noteToLua` writes an edited note over a copy of its source entry, which is how the style
survives an edit (#57).

## Choices made with Damien

- **The font is MDT's own,** bundled. With the site's font the same texts run about 25 % wider than
  in game, so they cover map that the game leaves clear.
- **An emptied text is deleted, as in MDT.**
- **An icon tag shows as it is written,** `{skull}`, until #113 draws it. MDT does the same with a
  tag it does not know.

## Decisions

### 1. The style is an optional, read-only field of the note

```ts
export interface MdtTextStyle {
  color: string            // six hex digits, lower case, no hash
  size: number             // MDT units, 6..48
  align: 'left' | 'center' | 'right'
  background: boolean
  rotation: number         // degrees counter-clockwise, 0 <= r < 360
}

export interface MdtNote {
  // …
  style?: MdtTextStyle     // present on a text object, absent on a note
}
```

`luaToObjects` fills it when the entry carries `tx`, with MDT's bounds and defaults. Its presence is
what makes a note a text object everywhere in the app.

- **The encoder never reads it.** `noteToLua` keeps writing over a copy of the entry, and
  `sameObject` ignores the style: nothing here edits it, so it cannot make an entry dirty.
- **A guest sees it without any change to `useRouteDoc.ts`.** Until somebody edits an object, each
  peer reads the objects from `source`. After that, adoption stores each object field by field, and
  `style` goes into the document as the plain value it is.

### 2. An emptied text is a deleted text, by rule rather than by action

A text object with no visible text is treated as gone in two places:

- **The map** does not draw it, unless it is selected. Then its empty frame stays, so the reader
  sees where the words they are typing will land.
- **The export** leaves it out, once it was edited here. An entry nobody touched still goes out
  verbatim, blank or not: that rule is older and stronger, and MDT writes no blank text anyway.

Nothing is removed from the document when the editor closes. The reader sees the same thing as a
removal, and three problems never arise:

- `Ctrl+Z` brings the text back in one press. A removal would be its own undo step, so the first
  press would bring back an invisible object and only the second its words.
- A string copied while the editor is still open on the emptied text does not carry it either.
- A route is stored as the string it exports, so the emptied text is gone for good at the next load.

A plain note is not concerned: an empty pin is still a pin, and a note starts its life empty.

### 3. The texts are HTML inside the map's own canvas

`TextLayer` is a new layer, mounted in `data-map-canvas` after the SVG. It sits over the mobs, the
pull outlines and the raid markers, as in MDT, and under the drawing surface, the legend and the
peers' cursors.

- **It zooms with the map** because the canvas's transform scales it. A size in MDT units becomes
  map pixels through `MAP_SCALE`, once, and no zoom level lays the text out again.
- **CSS does MDT's layout.** `white-space: pre` breaks lines where the text does, `text-align`
  aligns them, and the box wraps the widest one. The anchor is a translation by a share of the box's
  own width, and the rotation turns the box around its centre. Nothing has to be measured.

  With `f` the share of the alignment (0, ½, 1), `P` the padding and `(x, y)` the stored point in
  map pixels, the box sits at `left: x; top: y` and carries:

  ```
  transform: translate(calc(-f * 100% + (2f - 1) * P), -P) rotate(-rotation)
  ```

  CSS turns clockwise and MDT counter-clockwise, hence the sign.
- **The outline and the shadow** are `text-shadow`s in map pixels. Their width is set against a
  capture of the same route in game, not guessed.

### 4. A text takes the pointer only under *Select* and *Erase*

With any other tool, or none, it lets every press through to what lies beneath: a mob under a text
still answers the hover and the click. The text is already legible, so unlike a pin it has nothing
to open.

Under *Select* a click selects it and a drag moves it. Under *Erase* a click removes it. Like a
stroke's band, it answers only once its object carries an id. It reuses `useObjectDrag`, which #108
left ready for a third layer.

This differs from MDT, where a text also answers with no tool, and where an enemy over a text wins
the click. Here those gestures already belong to *Select*, and a note's pin already wins over a mob.

The selected text carries a gold frame, as MDT's does (`:31-32`, `:1591-1600`).

### 5. Inline colours are read by MDT's rules

`parseTextRuns(text)` (`src/lib/mdt/textRuns.ts`) splits a text into runs, each with its own colour
or none. It is `parseRichText` with runs in place of characters:

- `|c` and eight hex digits starts a colour, `|r` ends it, and a colour inside another replaces it;
- `||` shows as `|`: it is how the game's edit box stores a pipe somebody typed;
- anything else, a lone pipe or a tag included, stays as written.

`hasVisibleText(text)` is built on it, and decision 2 uses it on both sides.

### 6. The editor edits the raw text

`ObjectEditor` already writes `{ ...object, text }`, which carries `style` along. Its field shows
the text as MDT stores it, colour codes included, and the map shows the result as it is typed. Its
label says *Text* rather than *Note text* for a text object.

### 7. The font comes from npm, and only a page that shows a text fetches it

`@fontsource/archivo-narrow` (OFL-1.1) carries the weight MDT uses as files split by alphabet.
`TextLayer` imports its `700.css`. A browser downloads such a file only when a glyph on the page
needs it: 12 KB for Latin, 11 KB more for extended Latin. The build serves them, so the site still
calls no third party. Text in an alphabet the font lacks falls back to the reader's own fonts, as it
falls back to the client's in game.

`NOTICE.md` names the font, its authors and its licence.

## Alternatives rejected

- **A third kind of object, `text`.** It reads better in the types. But a session can mix a browser
  that has this version with one that still has the previous one open, and there an unknown kind is
  drawn by no layer and encoded as a stroke, which throws. A note with one more field is still a pin
  to the older one. MDT stores a text as a note for that very reason (`:45`).
- **Reading the style from `source` when drawing, through `from`.** It stores nothing twice, but
  every reader of an object would then need the preset's table too, and a stale `from` (#102) would
  dress a note in another text's style on screen.
- **SVG `<text>` in the map's existing SVG.** SVG neither breaks lines nor draws a background. Both
  would need each text measured after it renders, in a layout effect jsdom cannot run.
- **A layer over the map, as `NoteLayer` is.** A pin keeps its size at every zoom, so it belongs
  outside. A text does not: outside, its font size would change at each zoom notch, and the browser
  would round each letter's advance again every time.
- **Deleting the emptied text when the editor closes.** See decision 2.

## Known limits

- **Until #106 lands,** an imported text can be selected, moved or erased only after another edit
  has adopted the preset's objects, as a pin or a stroke.
- **A rotated text rewritten here can shift in game.** MDT moves its anchor for the new size
  (`keepPointInPlace`, `:434-444`). Here the same text shifts the same way, since the box turns
  around a centre that moves with its size, so the map shows what the game will show.
- **In a session with a browser that still runs the previous version,** texts whose objects that
  browser adopted carry no style, and show as pins until the route is imported again.
- **An icon tag is wider than the icon,** so a text holding one is wider here than in game until
  #113.

## Neighbouring work

- **#102 and #104** edit `useRouteDoc.ts`. This change does not touch it; it adds a test to
  `useRouteDoc.test.tsx`. Whichever pull request lands second merges `main` in.
- **#106** touches the layers' id checks. `TextLayer` checks an id in the same two places as
  `ObjectLayer`.
- **#113** replaces a tag's run with an icon: `parseTextRuns` is where a tag becomes a run of its
  own.

## Testing

**Unit.**

- `textRuns.test.ts`: plain text; one colour; a colour ended by `|r`, and one left open; a colour
  inside another; `||` and a lone pipe; a malformed code left as written; `hasVisibleText` on
  words, on spaces, and on colour codes alone.
- `objects.test.ts`, on `real-export-text.txt`: the styled text's and the default text's exact
  style, and no style on the plain note. On copies of those real entries: each bound and default of
  the table above.
- `objects.test.ts`, the encoder: an emptied text is left out, with its neighbours renumbered; an
  untouched blank one goes out by reference; an emptied plain note stays.

**Component** (jsdom).

- `TextLayer.test.tsx`: the runs and their colours, each alignment's and rotation's transform, the
  background, a blank text drawn only while selected, the pointer ignored without a tool, a click
  that selects, a drag that moves, an object with no id left inert.
- `DungeonMap.test.tsx`: a text object is drawn by `TextLayer` and gives no pin, and a plain note
  still gives one; a press on a text under *Select* does not pan the map.
- `ObjectEditor.test.tsx`: the label, and an edit that keeps `style`.

**Integration.** `useRouteDoc.test.tsx`: a guest reads the host's text objects with their style,
before and after adoption.

**End to end**, in `text-objects.spec.ts`, in a real browser, which alone proves the layout:

- importing the fixture shows two texts and one pin. The styled text is red, at its size, centred
  on its stored point, over a dark background, in the bundled font; the default one starts at its
  point;
- a zoom scales a text as it scales the map;
- a rotation added to the real entry turns the box around its centre;
- the drag test of #57 now drags the text itself, and the copied string still keeps its style;
- a text emptied in the editor and then deselected is gone from the map and from the copied string,
  and `Ctrl+Z` brings it back;
- a guest in a session sees the styled text.

**By eye.** A screenshot of the same route here and in game, side by side, shown to Damien.

## Documentation

- `README.md`, *Drawing on the map*: what a text object looks like, and what can be done to it.
- `NOTICE.md`: the font.
- `.claude/skills/mdt-pipeline/SKILL.md`: the model now holds a text's style, read and never
  written, and an emptied text is left out of the export.
- `.claude/skills/testing/SKILL.md`: the new end-to-end scenarios.

## The in-game check

The pull request lists it:

1. Import a route holding texts in several styles, here and in MDT, and compare the two maps.
2. Here, empty one text and move another, copy the MDT string and import it in MDT: the emptied one
   is gone, the moved one is at its new place in its own style.
