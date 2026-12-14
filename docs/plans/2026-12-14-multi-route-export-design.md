# Exporting several routes as one MDT string — design

**Goal:** a reader ticks several of their stored routes, across the dungeons of the page's season, and
copies one MDT string that carries them all, as MDT's *Multiple Routes* export writes it. MDT imports
it through its batch list, and so does this codex.

**Tracks:** the follow-up the multi-route import names (`docs/plans/2026-12-14-multi-route-import-design.md`,
"Not here": "The app exports one route per string."). Builds on that import (#109, closing #56) and on
the route list of #91 (`docs/plans/2026-12-14-route-list-design.md`).

## Measured

MDT read at `ptr-12.2` in the read-only clone at `C:/Users/damien/claude_perso/mdt-ptr-12.2`, the
same clone #109's design read. Its `Modules/RouteBatch.lua` is the installed release's.

**Writing.** `ExportRouteString` (`Modules/RouteBatch.lua:146-154`):

- exactly one route is written as a plain route string, "so it still works everywhere a route string
  does" (`RouteBatch.lua:146`, `150`);
- two or more as `{ routeBatch = BATCH_VERSION, routes = { … } }` (`RouteBatch.lua:151-153`), with
  `BATCH_VERSION = 1` (`RouteBatch.lua:7`).

Each entry is `GetRouteExportData(preset)` (`RouteBatch.lua:136-144`). It does four things. It gives
the stored preset a `uid` when it has none (`SetUniqueID`, `Modules/Transmission.lua:497`), so that
importing the string again finds it. It gives the preset an author (`EnsurePresetCreatedBy`,
`Modules/Presets.lua:40-48`). It copies the preset and sets `addonVersion` on the copy. It recolours
the pulls under the colour-blind palette.

**The bytes.** The real batch fixture (`src/lib/mdt/__fixtures__/real-export-batch.txt`, MDT 6.3.35)
inflates to a CBOR map of two entries. `routeBatch` comes first, as a byte string (`4a 72 6f 75 74 65
42 61 74 63 68`) with the value `01`. `routes` comes next, as an array of 8 maps (`88`). Nothing else
sits at the top level: no `addonVersion` or `text` on the wrapper.

**What MDT's import requires.** `DecodeRouteString` keeps a batch entry whose shape is valid
(`RouteBatch.lua:171-173`). A valid shape is a string `text` and a `value` table holding
`currentDungeonIdx`, `currentPull`, `currentSublevel` and a `pulls` table (`Presets.lua:379-391`).
Nothing on the import path reads `addonVersion`: MDT's own code reads it only to drop it before a
comparison (`RouteBatch.lua:618-622`). `routeToLua` writes `text`, `currentDungeonIdx`,
`currentSublevel`, `currentPull` and `pulls` on every route (`src/lib/mdt/route.ts:184-205`), so a
route the app writes passes. A route stored verbatim from an import is not rebuilt by `routeToLua`
until it is edited: it passes when MDT itself wrote it. `decodeRoutes` is deliberately looser than MDT
(`routeBatch.ts:67`), so only a hand-built batch could hold a route this check rejects, and MDT then
drops it (`RouteBatch.lua:171-173`).

**Picking the routes.** The *Multiple Routes* tab of the export dialog (`Modules/PresetDialogs.lua:249`,
built by `BuildMultipleRoutesExport`, `RouteBatch.lua:453-513`) works as follows:

- It lists `GetShareableRouteGroups(true)` (`RouteBatch.lua:454`, `120-122`). That is every route
  holding a mob in a pull or a drawing (`hasContent`, `RouteBatch.lua:32-40`), in the dungeons of the
  season selected in MDT's title bar (`currentSeasonDungeons`, `RouteBatch.lua:89-93`). The routes are
  grouped by dungeon, in the season's order, and kept in list order (`routeGroups`, `RouteBatch.lua:99-115`).
- Each dungeon has a checkbox labelled "<dungeon> (picked/total)", which picks or clears all its routes.
  Each route has its own checkbox (`buildRoutePicker`, `RouteBatch.lua:361-447`). A search box filters
  by route name, dungeon or author.
- When nothing of the season is picked yet, the current route starts picked (`RouteBatch.lua:459-467`).
  The picks last until the next reload (`RouteBatch.lua:28-29`).
- *Create export string* writes the string into a box labelled "%d route(s), %d characters"
  (`RouteBatch.lua:484-500`, `Locales/enUS.lua:427`).
- With nothing to share, the tab says "You have no routes in this season yet." (`RouteBatch.lua:455-457`,
  `Locales/enUS.lua:432`).

The *Current Route* tab beside it exports the open route (`PresetDialogs.lua:224-259`).

**Ours.**

- *Copy MDT string* writes `encodeMdtString(routeToLua(route))` to the clipboard for the route on screen
  (`src/components/route/RoutePanel.tsx:406-413`). It adds no `uid` and no `addonVersion`.
- Each stored route is that same string, under `midnight-codex:routes:<slug>:<id>`. It is written on
  every document update, except a guest's (`src/lib/mdt/useRouteDoc.ts:642-664`), so storage holds
  what the reader sees on their own route.
- `loadRoutes(slug)` (`src/lib/mdt/routeStore.ts`) reads a dungeon's list. Like a visit, it migrates the
  route stored before #107 under `midnight-codex:route:<slug>`. `importRoutes` already calls it for
  every dungeon an import writes to.
- A dungeon's season is `seasonOf(slug)` (`src/lib/seasons.ts:34-43`), and its `dungeons` are in the
  season's order.

## Decisions

Taken with Damien, 2026-12-14.

1. **Every dungeon of the page's season**, as MDT lists the season selected in its title bar. A group
   sharing a season's routes needs one string, which is what the batch is for. It also mirrors the
   import, which already writes across dungeons. Other seasons are left out, as MDT leaves them out.
2. **MDT's picker without its search box.** Each route has a checkbox with its pull count, and each
   dungeon has a checkbox labelled "<dungeon> (n/m)" that picks or clears all its routes. The open
   route starts ticked. There is no search box: a reader has a handful of routes per dungeon. The
   ticks are not kept once the dialog closes, whereas MDT keeps them until a reload.
3. **A *Copy several…* button beside *Copy MDT string*.** MDT puts this export beside the single one,
   so we do too. The button opens a dialog, and *Copy MDT string* keeps copying at once. It works in a
   session as well, since exporting changes nothing in the room.
4. **No `uid` and no `addonVersion` are added**, as with today's single export. A route keeps the
   `uid` it has: an imported route keeps the one it came with, and a route made here has none. The
   export stays read-only. Giving a route a `uid` on export, as `GetRouteExportData` does, would apply
   to both exports and has to write to storage and to the Y.js document, in a session too. It is filed
   as #110.

## Design

### The codec: `encodeRoutes`

`src/lib/mdt/routeBatch.ts` gains `encodeRoutes(mdts: string[]): string`, the counterpart of
`decodeRoutes`, as MDT's `ExportRouteString`:

- **One string** is decoded and its table written again as MDT2 with a raw deflate stream, untouched
  (`encodeMdtString(decodeMdtString(s).table)`), as MDT's own single export writes a fresh
  `TableToString` (`RouteBatch.lua:150`, `Transmission.lua:13-18`). It is not returned as stored: a
  string kept verbatim from an import may be a legacy or zlib-variant one, and MDT's `StringToTable`
  refuses anything not `!~MDT2~` (`Transmission.lua:20-23`). For a string this app wrote, the result is
  the stored string itself.
- **Two or more:** each string is decoded with `decodeMdtString`, and its table is wrapped as
  `new Map([['routeBatch', BATCH_VERSION], ['routes', new Map([[1, t1], …, [n, tn]])]])`, encoded with
  `encodeMdtString`'s default raw deflate, MDT's own. That insertion order is the one the fixture's
  bytes show, and the CBOR layer writes `routes` as an array because its keys run 1..n.
- **None** is a caller's bug and throws a plain `Error`, not an `MdtUserError`. The dialog never offers
  *Copy* with nothing ticked.

The routes are taken as tables decoded from their own strings, never rebuilt through `Route`. Going
through `luaToRoute` and `routeToLua` would re-derive what storage already holds.

### The store: `shareableRoutes`

`src/lib/mdt/routeStore.ts` gains `shareableRoutes(slug): ShareableRoute[]`, where a `ShareableRoute`
is `{ id, name, pulls, mdt }`.

- It reads the dungeon through `loadRoutes`, so a route still under the key from before the list is
  migrated and listed. Without that, a reader's routes in every dungeon they have not opened since
  #107 would be missing from the list. That would be every dungeon on the first deployment, since
  #107 is not deployed yet. The cost is that it writes what a visit writes, so it is called from the
  button's click, never while rendering.
- It keeps, in list order, every entry whose stored string exists and holds content. A fresh dungeon's
  in-memory route has no key and is skipped. So is an undecodable key, which `loadRoutes` already
  leaves out.
- Content is MDT's `hasContent`, read on the Lua table rather than on the `Route`, so that it answers
  as MDT answers: a pull entry with an integer key whose clone table is not empty, or an `objects` table
  that is not empty. It is a small exported helper, `hasContent(table)`, tested on its own.
- `pulls` is the number of pulls `luaToRoute` reads, which the dialog shows as "N pulls", as the import
  list does.

### The dialog: `RouteExportDialog`

`src/components/route/RouteExportDialog.tsx` uses #109's `DialogFrame`. It takes the groups and the id
to start ticked, and calls back with the picked strings or a cancel.

- **Groups:** one per dungeon of `seasonOf(slug).dungeons` holding at least one shareable route, in the
  season's order, headed by a checkbox "<dungeon name> (n/m)" in the reader's language. The checkbox is
  ticked when all its routes are, and clicking it ticks them all, or clears them all when all were
  ticked. Under it, one checkbox per route, with its name and "· N pulls".
- **Starts ticked:** the route open on the page, when it is among them and is the reader's own, that
  is when `collab.mode !== 'guest'`. A guest's screen shows the room's route, which is in none of their
  lists. A host's room route is saved to their own current key, so it is their own.
- **Buttons:** *Copy (n)*, disabled at 0, and *Cancel*. Escape or a press on the backdrop cancels, as
  `DialogFrame` already does for the import list. Focus goes to *Copy* when something starts ticked,
  else to *Cancel*, as the import list places it.
- **Nothing to share:** a sentence says so, and only *Cancel* is shown.
- **Copy:** the picked strings, in the dialog's order (season order, then list order), go through
  `encodeRoutes` onto the clipboard. The dialog closes and the panel's message line reports it. With
  two or more routes, it reads "3 routes copied as one MDT string. Paste it into MDT in game (Import)."
  With one, it is today's `route.copied`. A clipboard failure is reported as *Copy MDT string* reports
  one.

The list is not shared with `RouteImportDialog`. Their rows differ (*Replace*, greyed routes, no group
checkbox), and only the frame and the class names carry over. A shared list component would be shaped
by the two callers we have, which is too early.

### The panel

`RoutePanel` gains a *Copy several…* button in the row of *Copy MDT string*, *Copy a link to this
route* and *+ Pull*. Its click builds the groups with `shareableRoutes` for each dungeon of the season
and opens the dialog. The row grows to four buttons in a narrow column. It may wrap, which is checked
at 375 px and in the docked column.

### Strings

New keys in `src/lib/i18n/en.ts` and `fr.ts`, in the interface's existing voice ("string MDT" and the
familiar *tu* in French):

- the button;
- the dialog's title and summary;
- the group heading;
- *Copy (n)* and *Cancel*;
- the nothing-to-share sentence;
- the plural message for several routes copied.

A route's pull count reuses `routeImport.pulls`.

## Testing

TDD throughout.

- **`routeBatch.test.ts`, against the real fixture:**
  - The fixture's 8 route tables, each encoded alone, are passed through `encodeRoutes`. The CBOR it
    writes, inflated, equals the fixture's inflated CBOR byte for byte. This proves the wrapper's shape
    and key order against MDT's own output. It is not our encoder compared with itself: the route
    entries' bytes are already proved to be MDT's by #109's tests, and the wrapper's bytes are MDT's.
  - Also: one string comes back unchanged; `decodeRoutes(encodeRoutes(x))` reads the same names, uids,
    dungeons and pulls, in order; an empty list throws.
- **`routeStore.test.ts`:**
  - list order is kept;
  - a route with no enemy in any pull and no drawing is left out;
  - a route holding only a drawing is kept;
  - a route under the key from before the list is listed;
  - an undecodable key is skipped;
  - a dungeon with nothing stored gives nothing;
  - `hasContent` is checked on its own, MDT's empty-clone-table case included.
- **`RouteExportDialog.test.tsx`:**
  - the groups and their order;
  - the route that starts ticked;
  - the dungeon checkbox and its count;
  - *Copy (n)* disabled at 0;
  - Copy hands back the picked strings in order;
  - the nothing-to-share sentence;
  - Escape cancels.
- **`RoutePanel.test.tsx`:**
  - the button opens the list from real storage across two dungeons;
  - Copy writes a string that `decodeRoutes` reads back as the ticked routes;
  - the message;
  - a guest starts with nothing ticked.
- **End to end, `e2e/batch-export.spec.ts`:**
  - A browser fills three dungeons' lists by importing the real batch. It opens *Copy several…* on one
    of them, ticks routes in two dungeons and copies.
  - A second browser pastes the clipboard's string. Its import list shows exactly the ticked routes,
    under their dungeons.
  - The same runs on a 375×812 touch phone, with the dialog inside the screen.

**What no test here proves:** that MDT in game accepts the string. The byte-for-byte test against
MDT's own batch is the closest an automated test comes. The `mdt-pipeline` checklist asks for an
in-game re-import after a codec change, and only Damien can run it.

## Docs

- `README.md`: the route section gains the export.
- `.claude/skills/mdt-pipeline/SKILL.md`: "Two formats read, one written" now also writes the batch
  wrapper.
- `.claude/skills/testing/SKILL.md`: the coverage table and the end-to-end list.

## Not here

- Giving a route a `uid` (and an author) on export, as `GetRouteExportData` does. That covers both
  exports: #110.
- A search box over the routes, and ticks kept between two openings.
- A `?route=` link carrying a batch. The import reads one, but a batch string is long, and links are
  already measured against Discord's limit (`LINK_LIMIT`).
- Routes of other seasons.
