# Raid target markers on enemies — design

**Goal:** a route shows the raid target markers MDT stores on its enemies, and anyone editing it
can set and clear them: on a phone as well as with a mouse, live for every peer in a session, and
in a string MDT reads back with the same markers.

**Tracks:** Dudesons/keystone-codex#88.

## What MDT does

Read in the installed 6.3.35 release; the issue cites the same lines at `ptr-12.2` (c5c9ceb).

- **The menu.** Right-clicking an enemy blip opens a menu whose *Set Target Marker* submenu lists
  the eight markers, *None* and *Clear all Markers* (`Modules/DungeonEnemies.lua:368-403`).
- **The storage.** A marker belongs to an enemy clone, never to a pull:
  `preset.value.enemyAssignments[enemyIdx][cloneIdx] = 1..8`. 1 to 8 are star, circle, diamond,
  triangle, moon, square, cross and skull (`Modules/PresetTextIcons.lua:29`).
- **Three quirks of the storage.**
  - **The table appears late.** MDT creates `enemyAssignments` only when the menu first opens
    (`DungeonEnemies.lua:369`). Of our two real exports, `real-export.txt` carries it empty and
    `real-export-strokes.txt` does not carry it at all.
  - **"None" leaves an empty table behind.** It sets `assignments[enemyIdx][cloneIdx] = nil`, so
    an enemy whose last marker is removed keeps an empty `{}` (`:376-377`).
  - **"Clear all" wipes everything.** It runs `twipe(assignments)`, with no confirmation and no
    undo (`:392-397`).
- **The drawing.** The game's `UI-RaidTargetingIcon_<n>` texture is centred on the blip
  (`:819-834`, `DungeonEnemies.xml:111-115`). It is 12 units wide on a 20-unit blip, so 60 % of the
  blip's diameter (`defaultSizes`, `:95-109`). Each marker's colour is in `iconColors` (`:357-366`).
- **A planning note only.** MDT never marks a unit in game, and says so once, in a dialog, the
  first time a marker is set (`:379-382`, `Locales/enUS.lua:829`).
- **Live sessions.** MDT's live session sends no message for markers. Peers see them only when
  the whole preset is sent again.

## What we do today

- Nothing shows a marker, and nothing sets one.
- An imported marker survives anyway. `routeToLua` copies the imported `value` table and leaves
  `enemyAssignments` alone (`src/lib/mdt/route.ts:155-199`). That table reaches every peer inside
  the document's `source` string.
- A route with no `enemyAssignments` gains an empty one on export (`route.ts:165`). This design
  keeps that.

## Decisions

### 1. A marker's identity is its clone

`Route` gains `markers`, a record from a clone's key (`cloneKey(enemyIdx, cloneIdx)`, the
`"enemyIdx:cloneIdx"` string `src/lib/data.ts` already builds) to a marker from 1 to 8.

Objects needed `from`, a provenance index, because nothing else identifies an imported note.
A marker needs none: the clone it sits on is its identity, in the preset and in the document
alike. That is what keeps the rest of this design small.

### 2. The codec: `src/lib/mdt/markers.ts`

- **`luaToMarkers(preset)`** reads `value.enemyAssignments`. It keeps an entry only when its
  enemy key and its clone key are integers and its value is an integer from 1 to 8. Anything else
  is not ours to read: a value outside 1–8 (MDT's own code reserves later indices, `:829`), an
  empty `{}` left by *None*, a key we do not recognise. We show none of them.
- **`markersToLua(source, markers)`** builds the `enemyAssignments` to export. It compares
  `markers` with what `luaToMarkers(source)` read, and patches only the clones that differ, on a
  copy of the source's table:
  - **No difference** hands back the source's value itself, untouched, whatever it is. An
    imported route whose markers nobody touched therefore re-exports them byte for byte. This
    also covers an `enemyAssignments` that is not a table at all.
  - **A marker set or changed** writes `[enemyIdx][cloneIdx] = n`, creating the enemy's table if
    needed.
  - **A marker removed** deletes the clone's key. If that leaves the enemy's table empty, the
    enemy's key goes too. An empty `{}` that was already in the source stays: we did not make it.
  - **Entries we do not read** stay where they are, because the patch never touches them.
  - **A route created here** has no source, and its table is built from scratch.

  The rule is the same as `objectsToLua`'s: what we did not edit leaves exactly as it came in.
- **`routeToLua`** writes `markersToLua(route.source, route.markers)` into the copied `value`.
  A route with no source and no markers still gets the empty table of `route.ts:165`.

The CBOR layer needs nothing new: a contiguous `1..n` clone table goes out as an array and a
sparse one as a map, the rule `cbor.ts` already applies to pulls.

### 3. The document: how markers enter Y.js

This is the part #89 (the pull menu), #91 (several routes per dungeon), #56 (multi-route strings)
and #90 (the key level per route) may reuse.

- **One key under the route's map.** `doc.getMap('route')` gains `markers`, a `Y.Map<number>`
  keyed by clone key. It lives under the route's map, not at the top of the document, so that #91
  can hold several routes, each with its own markers.
- **Absent until the first edit, then adopted**, exactly as `objects` is
  (`src/lib/mdt/useRouteDoc.ts:478-495`). While the key is absent, `readRoute` derives
  `route.markers` from `source`. The first marker edit creates the map and fills it with
  `luaToMarkers(source)`, then applies the edit. From then on the map is authoritative. A session
  that never touches a marker leaves the document as it was.
- **`importRoute` and `reset` delete the key** in their own transaction, as they delete `objects`,
  for the same reason: an adopted map is a reading of the previous `source`, and must not outlive
  it.
  The deletion misses a map a peer adopts at the same moment, so a map lives under a key that names the
  `source` it was read from (amended on 2026-12-15, #102: `2026-12-14-import-race-design.md`).
- **Merging is per clone.** Two peers marking different mobs both keep their marker. On the same
  mob, the last writer wins, which is what a marker means.
- **The cost of laziness carries over.** Two peers whose *first* marker edits land in the same
  instant each create the map, and a `Y.Map` key is last-writer-wins: one of the two first edits
  disappears. The object design records the same cost, with the same reasoning, in its decision 1
  (`docs/plans/2026-08-18-mdt-object-editing-design.md`).
- **One helper adopts for both.** `withObjects` and the new `withMarkers` share
  `withAdopted(key, origin, create, fn)`. On first use, it creates the key from `source` in a
  transaction with no origin, then runs `fn` against it in a transaction under `origin` (decision 4
  says why they are two). Extracting it is a refactor of `withObjects`,
  guarded by the adoption tests already in `useRouteDoc.test.tsx`. A later feature that edits
  something the preset carries (#90's key level, say) calls the same helper.
- **The actions.** `setMarker(ref, marker | null)` sets or removes one clone's marker.
  `clearMarkers()` empties the map, which removes every marker we read. Entries we never read stay
  in `source`, and the patch in decision 2 leaves them alone. This is the one place we part from
  MDT's `twipe`: we do not delete what we cannot show.

### 4. Undo covers markers

Marker edits pass a new origin, `MARKER_EDIT`, which joins `OBJECT_EDIT` in the `UndoManager`'s
`trackedOrigins`. One stack serves both, in the order the edits were made. As for objects, it holds
only this session's own edits, never a peer's or a pull's.

**The adoption stays outside undo** (amended on 2026-12-14, #97, as for objects in decision 9 of
`docs/plans/2026-08-18-mdt-object-editing-design.md`). `withAdopted` adopts in a transaction with
no origin, then applies the edit under `MARKER_EDIT`, so undoing the first edit takes back that
edit alone and leaves the map. This decision first had undo remove the adoption with the first
edit. That made one exception to *never a peer's*: a marker a peer had set since lived inside the
adopted map, and went with it, on both peers. A session that sets a marker and undoes it now
leaves the adopted map behind. It shows the same markers and exports the same string.

*Clear all* therefore needs no confirmation, since `Ctrl+Z` takes it back. MDT offers neither.

### 5. The gesture: a marker tool

The page gets a sixth tool, `marker`, in `ObjectToolbar`. Damien chose it over the two
alternatives below.

- **The palette.** With the tool up, a palette replaces the brush controls under the strip. It
  holds the eight markers, *None*, and *Clear all*, which is disabled while the route carries no
  marker. One line under it says what MDT's dialog says: a marker is a planning note, and nothing
  marks the mob in game. No modal dialog.
- **The choice is local.** The chosen marker is page state, like the brush colour: a preference
  about the next tap, not part of the route. It starts on the skull.
- **A tap on a blip** sets the chosen marker on **that clone alone**, never on its pack, because
  MDT stores markers per clone. Tapping a clone that already carries the chosen marker removes it.
  With *None* chosen, a tap removes whatever marker is there.
- **The rest of the map is unchanged.** While the tool is up, a tap changes no pull. A right-click
  still pins the mob's card. Like *Select* and *Erase*, the tool mounts no `DrawSurface`, so the
  blips stay hittable. `Escape` drops the tool, as it drops the others.
- **On a phone** the toolbar lives in the *Mob & tools* drawer, so changing marker means opening
  the drawer again. That is the cost of this choice, and an accepted one.

Rejected:

- **A right-click menu, as in MDT**, with a long press on a phone. Pinning a card would take two
  clicks, a long press competes with panning and zooming by touch, and a menu floating over the
  map needs placing.
- **Both the tool and the menu.** Two paths to write and test, and the conflict with pinning would
  still need settling on the menu's side.

### 6. The art: eight glyphs drawn here

`MarkerGlyph` draws each marker as an SVG shape in MDT's colour (`iconColors`), with a dark
outline: star, circle, diamond, triangle, moon, square, cross, skull. The palette and the map use
the same component.

On a blip, the glyph sits at the centre and spans 60 % of the blip's diameter, as MDT's does. The
map draws every glyph in a layer of its own, after every blip and every pull number, over the
pull's colour and the indicator pips alike. Each carries `data-marker="<n>"` and
`data-marker-clone="<cloneKey>"`, and fades with its blip while another mob is highlighted. In a
dense pack a later blip can cover an earlier one whole, as clone 11:16 covers 11:13 in the real
export, so a glyph drawn inside its own blip can vanish. MDT stacks overlapping blips too, but
raises the hovered one, which a touch screen cannot do. A layer above every blip and every pull
number keeps each marker visible, at the cost of a little of a neighbour's portrait or pips.
Markers show in route mode only, as the drawn objects do: they belong to the route.

Rejected: **the game's textures**. They live in the client's CASC storage, not in the addon, so
shipping them needs a fetching step and a licensing decision about Blizzard art. The research for
#58 found that licence unclear.

### 7. Names: interface words, in both languages

MDT names markers with `_G["RAID_TARGET_"..i]` (`:388`), a global the game client provides. No
MDT locale file and no Wowhead label carries it, so the pipeline has no source for these names.
They become interface words in `en.ts` and `fr.ts`, as *Graveyard* and *Shortcut* already are.

| Key | English | French |
| --- | --- | --- |
| `marker.star` … `marker.skull` | Star, Circle, Diamond, Triangle, Moon, Square, Cross, Skull | Étoile, Cercle, Losange, Triangle, Lune, Carré, Croix, Crâne |
| `map.toolMarker` | Raid marker | Marqueur de raid |
| `map.markerNone` | None | Aucun |
| `map.markersClear` | Clear all markers | Effacer les marqueurs |
| `map.markerNote` | A planning note: nothing marks the mob in game. | Une note de plan : rien ne marque le mob en jeu. |

Damien confirmed the French names against the client's menu. The clear action follows the wording
of MDT's own menu, *Clear all Markers*, which the French client shows as *Effacer les marqueurs*.

### 8. Floors

Markers belong to clones, and `Blip` draws them. When #19 filters blips by floor, markers follow
with no change here.

## A real export is required

Neither committed fixture carries a marker. The codec is tested against a new real export,
`src/lib/mdt/__fixtures__/real-export-markers.txt`, made by Damien in game, in a dungeon of the
current season. It carries:

- seven of the eight markers, several of them on clones of the same enemy;
- the skull set and then removed with *None*, as its enemy's only marker, which leaves MDT's empty
  `{}` behind: the export confirms that it does;
- a pull.

The skull is the one marker it lacks, because removing it is what made the empty table. Its value,
8, differs from the others only as a number: CBOR writes all eight as the same one-byte integer,
and the unit tests built by hand cover it.

Only its route name is rewritten, with `scripts/patch-fixture-name.mjs`, as for the other two
fixtures. `__fixtures__/README.md` says what it holds and why.

## Out of scope

- MDT's one-time warning as a modal dialog. The palette's line says the same thing every time.
- Hiding markers from the legend, as the pips can be.
- Markers in the pull list or the briefing.
- Values outside 1–8. MDT draws none of them, and we keep them untouched.

## Testing

- **Unit, `src/lib/mdt/markers.test.ts` (new).**
  - `luaToMarkers` reads the real export's markers, and skips the empty `{}`, a value outside 1–8
    and a non-integer key.
  - `markersToLua` hands back the source's own table when nothing changed.
  - It sets, changes and removes a marker, drops an enemy left empty, keeps an empty `{}` that was
    already there, and keeps entries it never read.
  - A route created here builds its table from scratch.
- **Codec, `src/lib/mdt/codec.test.ts`.**
  - The real export round-trips through `luaToRoute` and `routeToLua` with its `enemyAssignments`
    serialised to the same bytes.
  - Rebuilding that table from scratch out of the markers it holds gives MDT's array-or-map shape
    at every level. Only the shape is compared: a CBOR map's key order is Lua's hash order, which
    MDT decodes in any order.
- **Y.js, `src/lib/mdt/useRouteDoc.test.tsx`.**
  - The key is absent until the first marker edit, which adopts the imported markers.
  - Set, change, remove and clear all work.
  - A marker replicates to a peer.
  - `importRoute` and `reset` delete the key.
  - Undo and redo reach a marker edit and *Clear all*, and the first undo leaves the adoption in
    place. A peer's marker is never undone, one set inside the adopted map since included.
  - The adoption tests already in the file keep passing through the `withAdopted` refactor.
- **Components, jsdom.**
  - `ObjectToolbar` shows the palette under the marker tool only.
  - `MarkerPalette` reports the chosen marker, *None* and *Clear all*, which is disabled with no
    marker.
  - `DungeonMap` draws `data-marker` for a marked blip, after every blip and every pull number.
  - `DungeonPage`:
    - with the tool up, a tap marks one clone and changes no pull;
    - a second tap removes the marker;
    - *None* removes;
    - a right-click still pins;
    - in the codex tab, no marker shows.
- **End-to-end, `e2e/markers.spec.ts` (new).**
  - A route imported from the real export shows its markers on the right blips.
  - A marker set in one browser appears in a second browser in the same session.
  - The string the first browser copies carries it.
- **In game, by Damien.** The string exported after setting markers here reimports in MDT with
  the same markers. The tests prove the serialisation, not the client's acceptance
  (`mdt-pipeline` skill, checklist item 4).
- **Docs.**
  - The README's *Drawing on the map* section names the sixth tool.
  - The testing skill names the new e2e scenarios and the new fixture.
  - The `mdt-pipeline` skill adds `enemyAssignments` to what the codec edits, under *Never lose
    what we cannot edit*.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/markers.ts` (new) | `RaidMarker`, the marker table (names, colours), `luaToMarkers`, `markersToLua` |
| `src/lib/mdt/route.ts` | `Route.markers`, read in `luaToRoute`, written in `routeToLua` |
| `src/lib/mdt/useRouteDoc.ts` | `withAdopted`, the `markers` key, `setMarker`, `clearMarkers`, `MARKER_EDIT` |
| `src/components/map/MarkerGlyph.tsx` (new) | the eight glyphs |
| `src/components/map/DungeonMap.tsx` | a `markers` prop, the glyphs in a layer above every blip |
| `src/components/route/ObjectToolbar.tsx` | the `marker` tool and its palette |
| `src/components/route/MarkerPalette.tsx` (new) | the palette |
| `src/routes/DungeonPage.tsx` | the chosen marker, the tap, the props |
| `src/lib/i18n/en.ts`, `fr.ts` | the keys of decision 7 |
| `src/lib/mdt/__fixtures__/real-export-markers.txt` (new), `README.md` | the real export |
| `e2e/markers.spec.ts` (new) | the end-to-end scenarios |
| `README.md`, `.claude/skills/testing/SKILL.md`, `.claude/skills/mdt-pipeline/SKILL.md` | docs |
