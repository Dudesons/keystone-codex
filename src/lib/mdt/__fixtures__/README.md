# In-game compatibility fixtures

`real-export.txt`, `real-export-strokes.txt`, `real-export-markers.txt`,
`real-export-batch.txt`, `real-export-text.txt` and `real-export-icons.txt` each hold a string
exported from MDT in game. They are the only thing that proves a string produced here will be
accepted by the game — the other tests only validate our own internal consistency and RFC 8949
conformance.

`real-export-strokes.txt` exists because `real-export.txt` carries notes only: it is the
fixture behind `luaToObjects`'s stroke and arrow tests in `objects.test.ts`. Its `objects`
table holds 11 entries — 8 notes and 3 strokes: one freehand line, drawn with 108 points, and
two 2-point arrows. (Two arrows, not one — the stroke tests check for exactly that.)

`real-export-markers.txt` exists because neither `real-export.txt` nor `real-export-strokes.txt`
carries a raid target marker: MDT creates `value.enemyAssignments` only when its marker menu is
first opened, so `real-export.txt` holds it empty and `real-export-strokes.txt` not at all. It is
the fixture behind `markers.test.ts`, `codec.test.ts`, `useRouteDoc.test.tsx` and
`e2e/markers.spec.ts`.

- Dungeon: `murder-row` (`currentDungeonIdx` 160), 1 pull.
- Markers, as `enemyIdx:cloneIdx → marker`: `11:13 → 4` (triangle), `11:16 → 5` (moon),
  `11:17 → 6` (square), `11:18 → 7` (cross), `11:46 → 1` (star), `12:5 → 2` (circle),
  `12:6 → 1` (star), `17:5 → 3` (diamond). Seven of the eight markers: the skull is absent.
- Enemy 15 holds an empty table: its only marker, the skull, was removed with *None*, which is
  what MDT leaves behind.
- MDT writes these tables in Lua's hash order, which is not stable: an earlier export of the same
  route listed enemy 11's clones in another order. That is why a rebuilt table is compared by
  shape, never by bytes.

`real-export-batch.txt` exists because the others each carry one route: it is a string of MDT's
*Multiple Routes* export (`Modules/RouteBatch.lua:146-154`), `{ routeBatch = 1, routes = { … } }`,
exported from MDT 6.3.35 (`addonVersion` 6335). It is the fixture behind `routeBatch.test.ts`,
`e2e/batch.spec.ts` and `e2e/batch-export.spec.ts`, and the proof that `encodeRoutes` writes MDT's
wrapper: its eight routes, each encoded alone, wrap back into the same CBOR bytes.

- Routes, in the string's order: `batch route 1` (`murder-row`, 14 pulls), `batch route 2`
  (`murder-row`, 14 pulls), `batch route 3` (`murder-row`, 14 pulls), `batch route 4`
  (`murder-row`, 1 pull), `batch route 5` (`den-of-nalorakk`, 14 pulls), `batch route 6`
  (`den-of-nalorakk`, 14 pulls), `batch route 7` (`the-blinding-vale`, 12 pulls) and
  `batch route 8` (`the-blinding-vale`, 13 pulls).
- Every route carries a `uid`, as MDT's export gives each one (`RouteBatch.lua:136-139`).

`real-export-text.txt` exists because none of the others carries a text object, the styled labels
MDT stores as notes flagged `tx` (`Modules/PresetText.lua:45-50`). A `tx` entry written by hand
would only test our reading of that file. It is the fixture behind the text tests of
`objects.test.ts`, `codec.test.ts`, `useRouteDoc.test.tsx` and `e2e/text-objects.spec.ts`.

- Exported from MDT 6.3.37 (`addonVersion` 6337). Dungeon: `murder-row` (`currentDungeonIdx` 160),
  1 pull, empty.
- One raid marker, as `enemyIdx:cloneIdx → marker`: `5:1 → 8` (skull).
- Its `objects` table holds three entries, whose `d` ends in:
  - a styled text: `"pull this pack"`, `"ff3030"`, `16`, `"CENTER"`, `true` — text, colour, size,
    alignment, background;
  - a text in the default style: `"plain text"`, `"ffffff"`, `12`, `"LEFT"`, and no background key;
  - a plain note: `"plain note"`, and no `tx`.
- Both texts are upright, so neither has the rotation MDT keeps in `d[10]`: `objects.test.ts` adds
  one to their entries. No text holds an inline colour (`|cff…|r`) or an icon tag (`{skull}`).

`real-export-icons.txt` exists because no text of the others holds an icon tag: a tag written by hand
would only test our reading of MDT's picker (`Modules/PresetTextIcons.lua`). It is the fixture behind
`iconTags.test.ts`, `codec.test.ts` and `e2e/text-icons.spec.ts`.

- Exported from MDT 6.3.37 (`addonVersion` 6337). Dungeon: `murder-row` (`currentDungeonIdx` 160),
  1 pull, empty.
- Its `objects` table holds two entries:
  - an upright text in the default style, `"test {star}{tank}{Death Knight}{spec:71}"`: a raid marker, a
    role, a class and a specialization, each inserted with MDT's *Insert Icon*. It holds no spell;
  - a freehand stroke of 41 segments, partly rubbed out with MDT's eraser: at two places, before the
    segments 21 and 22 counted from 0, a segment does not start where the one before it ends. It reads as
    three pieces, of 22, 2 and 20 points. No other export holds such a stroke, so the tests of gaps in
    `objects.test.ts`, `useRouteDoc.test.tsx` and `e2e/drawing-tools.spec.ts` rest on this one.

The test compares the **decompressed CBOR**, not the final string: two correct deflate
compressors produce different streams for the same input, and the game decompresses both.
The invariant that matters is that the serialized bytes coincide.

## Every fixture has been anonymized

Only the bytes of the `text` field (the route's own name) and, where present, the
`createdBy` table's `name` and `realm` fields were rewritten, by
`scripts/patch-fixture-name.mjs`. Those three string values are the only bytes that differ
from the game's export; every other byte is exactly what the game emitted. A batch holds one `text` and one
`createdBy` per route; every one of them was rewritten, the names numbered in the string's order.

The patch is surgical on purpose. Decoding then re-encoding the whole fixture with our own
encoder would have made the test **circular** — it would have compared our code to itself and
proved nothing about in-game compatibility. By patching in place, the test keeps verifying
that our encoder reproduces MDT's byte layout for maps, arrays, floats, integers, booleans
and sparse indices.

## What this fixture caught

Three divergences only a real export could reveal, all found and fixed thanks to it:

1. **Strings in major 2.** Lua only has byte strings: `C_EncodingUtil.SerializeCBOR` emits
   major 2 (byte string), never major 3 (text string). Our decoder was therefore returning a
   `Uint8Array` where a table key was expected.
2. **Raw deflate.** `Enum.CompressionMethod.Deflate` writes no zlib header.
3. **Empty table.** `{}` goes out as an empty array (`0x80`), not an empty map (`0xa0`). That
   was the last divergence, one byte out of 982.

## Renewing a fixture

If a patch changes the format, export a new route from MDT, replace the contents of the
fixture, then re-anonymize it with `scripts/patch-fixture-name.mjs "weekly route" <path>`
(the path defaults to `real-export.txt`). Both tests are skipped automatically when their
fixture is absent, so the repository stays testable without either.
