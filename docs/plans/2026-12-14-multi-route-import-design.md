# MDT's multi-route strings — design

**Goal:** a string MDT exported with several routes imports instead of failing with *Invalid MDT
preset: no "value" field.* Every route in it can join its own dungeon's list, after a list where the
reader picks them and chooses, route by route, between replacing a route they already have and
keeping a copy. The reader is told what happened to each one.

**Tracks:** Dudesons/keystone-codex#56. Builds on the route list of #91
(`docs/plans/2026-12-14-route-list-design.md`).

## Measured

MDT read at `ptr-12.2` (`c5c9ceb`, version `6.4.0-alpha1`), in the read-only clone at
`C:/Users/damien/claude_perso/mdt-ptr-12.2`. The installed release, 6.3.35, carries a
`Modules/RouteBatch.lua` identical to the clone's, and the same export dialog
(`Modules/PresetDialogs.lua:221-260`).

**The string.** One string can carry many routes as `{ routeBatch = BATCH_VERSION, routes = { route,
... } }`, with `BATCH_VERSION = 1` (`Modules/RouteBatch.lua:5-7`). `ExportRouteString` writes a plain
route string when exactly one route is exported, and the wrapper otherwise (`RouteBatch.lua:146-154`).
Each route in it is a copy of the preset with `uid`, `createdBy` and `addonVersion` set
(`RouteBatch.lua:132-144`).

**Exporting several.** The export dialog's *Multiple Routes* tab (`PresetDialogs.lua:249`) lists the
routes of the season selected in MDT's title bar (`RouteBatch.lua:454`, `88-93`) that hold a mob in a
pull or a drawing (`RouteBatch.lua:31-40`), grouped by dungeon; *Create export string* makes one
string of the picked ones (`RouteBatch.lua:484-500`).

**Reading.** `DecodeRouteString` (`RouteBatch.lua:161-176`):

- a table without `routeBatch` is one route, kept if its shape is valid;
- a `routeBatch` that is not a number, or above `BATCH_VERSION`, is refused with "This string needs a
  newer version of MDT." (`routeBatchNewerVersion`, `Locales/enUS.lua:431`);
- every entry of `routes` whose shape is valid is kept, the rest dropped without a word; none kept is
  "Invalid import string". A valid shape is a string `text` and a `value` table with
  `currentDungeonIdx`, `currentPull`, `currentSublevel` and a `pulls` table
  (`Modules/Presets.lua:379-391`).

**Importing a batch.** The import box hands a batch to a list (`PresetDialogs.lua:81-94`):

- one row per route, grouped by dungeon, a route listed twice by `uid` kept once
  (`RouteBatch.lua:254-259`);
- every route of a known dungeon ticked; a route of a dungeon this MDT lacks shown disabled, with a
  tooltip saying to update MDT (`RouteBatch.lua:262-265`, `329-337`);
- a route whose `uid` matches one of the player's routes of its dungeon — the first in list order
  (`findByUID`, `RouteBatch.lua:67-72`, `186-192`) — gets an *Overwrite* checkbox, ticked only under
  the *Always overwrite matching routes on import* setting (`RouteBatch.lua:265`, `338-344`);
- a summary, "This string contains %d route(s) from %d dungeon(s). Pick the ones to import."
  (`RouteBatch.lua:322`), and *Import (N)* and *Cancel* (`RouteBatch.lua:347-350`).

`ImportRouteBatch` then puts each ticked route into its own dungeon's list
(`RouteBatch.lua:213-232`): with *Overwrite*, in the matching route's place; otherwise added under a
name made unique, with its `uid`, or with a fresh one when it matched. It shows the imported route of
the current dungeon, or else the first imported route, switching dungeon (`RouteBatch.lua:233-243`).

**Importing one route.** `ImportPreset` switches to the string's dungeon (`Presets.lua:411-414`) and
looks for a route there with the same `uid` (`Presets.lua:415-424`). With none, the route is added
under a unique name (`Presets.lua:464-484`). With one, a dialog asks *Overwrite*, *Make copy* or
*Cancel* (`Presets.lua:497-521`). An *Overwrite* whose route was deleted meanwhile adds it instead
(`Presets.lua:452-458`).

**Ours.**

- `luaToRoute` reads `value` at the table's root and throws `noValue` without it
  (`src/lib/mdt/route.ts:94-96`): a batch fails there.
- Outside a session, an import calls `listActions.add`, which refuses another dungeon's route
  (`wrongDungeon`), keeps the string's `uid` and matches nothing (`src/lib/mdt/useRouteDoc.ts:1100-1107`;
  #91's decision 3 left matching to this issue). In a session, it calls `actions.importRoute`, which
  replaces the shared route for everyone and refuses another dungeon's route
  (`useRouteDoc.ts:831-853`). `RoutePanel` chooses between them (`src/components/route/RoutePanel.tsx:241-246`).
- A `?route=` link is offered by `ArrivalDialog` and accepted through the same `load`
  (`RoutePanel.tsx:284-300`); a successful import removes the parameter (`src/routes/DungeonPage.tsx:101-110`).
  The app only ever builds a link from one route (`RoutePanel.tsx:103-105`).
- `listActions` reads `stored` from the render, so N `add` calls in one event would list only the
  last one (#91's hand-over).
- `scripts/patch-fixture-name.mjs` rewrites the first `text`, `name` and `realm` it finds
  (`buffer.indexOf`, line 48). A batch holds one of each per route.

## Decisions

Damien decided each of these during brainstorming.

1. **A batch imports every route into its own dungeon's list, as MDT does.** One paste brings a
   season's routes; the page opens the first one for its own dungeon.
2. **A list to tick comes first, as MDT's.** Nothing is written until *Import*.
3. **Matching by `uid` applies to a single route too.** A single string of this page's dungeon that
   matches nothing imports exactly as before; one that matches goes through the list, on one row.
4. **In a session, a batch is refused, with the reason.** A session still shares one route: a room
   carries one document.
5. **A `?route=` link carrying a batch takes the same list as a paste.**
6. **A single route of another dungeon is imported into that dungeon's list**, through the list, on
   one row. The refusal it meets today protected the document on screen from another dungeon's mob
   references; the route no longer touches that document.

## Design

### Reading a string: `src/lib/mdt/routeBatch.ts`, new

```ts
/** One route a string carries, as the import list shows it. */
interface IncomingRoute {
  /** Its own MDT string: the pasted string itself for a single route, re-encoded from the batch otherwise. */
  mdt: string
  name: string
  uid?: string
  mdtIndex: number
  /** Null for a dungeon this codex does not carry. */
  slug: string | null
  pulls: number
}

interface IncomingRoutes {
  batch: boolean
  routes: IncomingRoute[]
}

function decodeRoutes(input: string): IncomingRoutes
```

- **No `routeBatch` key:** one route, read by `luaToRoute` exactly as today, its string the one pasted.
  Its errors stay today's: `noValue`, and `notInPool` for a dungeon the codex does not carry, since a
  lone route that cannot be imported needs no list.
- **`routeBatch` not a number, or above 1:** `MdtUserError('batchTooNew')`.
- **`routes`,** in order of their integer keys. An entry without a `value` table is not a route and is
  dropped, as MDT drops an invalid shape. An entry of a dungeon the codex does not carry is kept, with
  `slug: null`, its name read from `text` and its index from `value.currentDungeonIdx`. No entry left:
  `MdtUserError('batchEmpty')`.
- **A `uid` seen twice:** the first route keeps it, the later ones are dropped.
- **A batch route's string** is its own table re-encoded, `encodeMdtString(table, decoded.deflate)`.
  Its CBOR is the slice of the batch MDT wrote for it, which the test checks on the real export.

`luaToRoute` does not change.

### Storage: `src/lib/mdt/routeStore.ts`

- `RouteEntry` gains `uid?: string`, read with the name: `routeName` becomes `routeInfo`, returning
  both or null.
- `findMatch(entries, uid)`: the first entry, in list order, with that `uid`.
- `importRoutes(picks: { route: IncomingRoute; overwrite: boolean }[]): ImportOutcome[]`, for every
  dungeon at once:
  - each dungeon of the picks is read once with `loadRoutes`, which migrates and repairs as a visit
    does;
  - the match is looked up there, at import time, not when the list opened;
  - **overwrite, with a match:** the matching route's key takes the imported string, under a name
    made unique among the dungeon's other routes; it keeps its place in the order;
  - **no overwrite, with a match:** the route is added without its `uid`, under a unique name;
  - **no match:** the route is added with its `uid`, under a unique name — whether or not
    *Overwrite* was ticked, as MDT adds a route whose match is gone;
  - **the first imported route of each dungeon becomes its current one**, so a link to that dungeon
    lands on it;
  - **a dungeon with no stored route** gets the imported routes as its whole list: the empty route
    `loadRoutes` keeps in memory for a fresh dungeon is not written;
  - each route's key is written before the index names it, as in #91;
  - each outcome carries the slug, the id, the name and, when one was replaced, the name it replaced;
    when the route matched one it did not replace, that route's name, for the report's copy line.
- A quota error stops the import and is thrown. Keys already written stay and are listed by the next
  `loadRoutes`, since the keys are the truth.

### The hook: `src/lib/mdt/useRouteDoc.ts`

- `listActions.importRoutes(picks)` writes the route on screen to its key (`keepCurrent`), calls the
  store's `importRoutes`, and reads the page's list again with `loadRoutes`. If the page's dungeon
  received a route, it opens the dungeon's new current route in a fresh document, as `open` does,
  undo history included; otherwise the document on screen stays. It returns
  `{ opened: Route | null, outcomes }`, and does nothing while the list is locked.
- `add` is unchanged: it stays the path of a single route of this dungeon that matches nothing.
- Nothing in `actions` changes; the code #92 is changing stays untouched.

### When the list shows

`RoutePanel` decodes with `decodeRoutes`, then:

| Session | String | What happens |
| --- | --- | --- |
| none | one route, this dungeon, no match | `listActions.add`, as today |
| none | one route of another dungeon, or with a match | the list |
| none | a batch | the list |
| open | one route | `actions.importRoute`, as today, `wrongDungeon` included |
| open | a batch | refused with `batchInSession` |

"Open" means `collab.status` is not `off`, paused included, as the route list's lock does.

- **The import box** is emptied once an import is done; *Cancel* leaves the text in it.
- **A `?route=` link,** outside a session, shows the list in place of `ArrivalDialog`'s route card
  whenever a paste of the same string would: *Cancel* declines the offer, *Import* removes the
  parameter, as accepting does today. A link whose string does not decode keeps today's card, and
  accepting it shows the error. In a session, the route card stays, and accepting a batch is refused
  with `batchInSession`; the refused offer is dropped, as one is today.
- **Matches** shown in the list are looked up with `findStoredMatch`, which reads each dungeon's list
  without writing anything, so working out the list while rendering writes no storage. A route still
  under the key from before #91 is not looked at there; the import migrates it and looks the match
  up again, so at worst it turns into a copy the report names.

### The list: `src/components/route/RouteImportDialog.tsx`, new

- **Frame:** centred over the map, as `ArrivalDialog` is, and for its reason. The frame — backdrop,
  Escape, focus placed on opening, its width — moves out of `ArrivalDialog` into a component both
  use, rather than being copied.
- **Title** *Import routes*. **Summary:** "This string holds {n} routes. Pick the ones to import."
  It counts routes only: `plural` takes one count, and the groups below already show the dungeons.
  For a single route: "This route is for {dungeon}.", and "You already have it as “{name}”." when it
  matches.
- **Groups** in the order their dungeons first appear in the string, each headed by the dungeon's
  name in the reader's language.
- **A row:** a ticked checkbox with the route's name and its pull count. A route that matches adds an
  unticked *Replace “{name}”* checkbox, titled "Replaces your route “{name}”. Unticked, the route is
  imported as a copy." (MDT's `routeBatchOverwriteTooltip`, `Locales/enUS.lua:435`).
- **A dungeon the codex does not carry** is headed "MDT dungeon {mdtIndex}"; its rows are unticked and
  disabled, with "This codex does not cover this dungeon."
- **Footer:** *Import ({n})*, disabled at 0, focused on opening; *Cancel*. Escape and a press on the
  backdrop cancel.
- **On a phone** the rows scroll inside a bounded height, so the footer stays in the 375 × 812
  window, and *Replace* wraps under the route's name.

### The report

In the panel's message line, where an import reports today.

- **An import through `add`** reports as today: "“{name}” imported: {n} pulls."
- **An import through the list** reports one line per imported route, grouped by dungeon:
  - "“{name}” added."
  - "“{name}” replaced “{old}”."
  - "“{name}” added as a copy: you already had “{match}”."
- **Each other dungeon's group** ends with an *Open* link to its route page, which opens on its first
  imported route.
- **Last, what stayed out:** "Not imported: {n} unticked, {m} for a dungeon this codex does not
  cover.", each part only when it is not zero.
- **The page** opens its first imported route, its last pull current, as after an import today.

### Strings, in `en.ts` and `fr.ts`

The list's title, its summary (plural), the two single-route sentences, *Replace “{name}”* and its
title, the unknown dungeon's heading and reason, *Import ({n})* and *Cancel*, the report's lines and
*Open*, and the errors `batchTooNew`, `batchEmpty` and `batchInSession`. `mdtError.noValue` stays, for
a single route without `value`.

### Divergences from MDT, accepted

- A copy loses its `uid` rather than drawing a new one: the app draws none, and its *Duplicate*
  already drops it (`useRouteDoc.ts:1084-1085`).
- An overwritten route's name is made unique among the others; MDT keeps the imported name as it is.
- No *Always overwrite* setting: *Replace* starts unticked.
- A batch entry counts as a route when it has a `value` table, the test `luaToRoute` applies today,
  looser than MDT's shape check: an entry MDT drops for a missing `currentPull` is listed here.
- The page does not switch to another dungeon; the report links to it.

### Not changed

- `luaToRoute`, `routeToLua` and the MDT string a route is saved, exported and shared as.
- `actions`, the objects, markers, undo, and the code #92 is changing.
- A session shares one route. The relay and the room are untouched.
- The app exports one route per string. Exporting several, MDT's *Multiple Routes*, is a follow-up.

## Testing

- **The fixture.** `src/lib/mdt/__fixtures__/real-export-batch.txt`: three routes exported together
  from MDT 6.3.35 in game, two in one dungeon and one in another, anonymised by
  `patch-fixture-name.mjs`. The script now rewrites every occurrence: each `text` of a batch becomes
  `<name> 1`, `<name> 2`, …; a file with one keeps `<name>`, so the existing fixtures re-anonymise to
  the same bytes; every `name` and `realm` becomes `Anon`. Before committing, the batch is decoded
  before and after the patch and the two tables compared: only those fields may differ.
- **Unit (`routeBatch.test.ts`).**
  - On the real batch: recognised as a batch, three routes with their dungeons, names and uids in
    the string's order; each route's CBOR found verbatim inside the batch's, MDT's own bytes.
  - `real-export.txt` reads as one route whose string is the one pasted.
  - Wrappers built around the fixture's own routes, for what MDT's interface cannot produce — MDT's
    headless tests do the same (`scripts/headless/route_batch_steps.lua:303`, `326`): `routeBatch` 2
    or not a number; no route; an entry that is not a route, dropped; a `uid` twice; a dungeon the
    codex does not carry.
- **Unit (`routeStore.test.ts`).** Add, overwrite, copy without its `uid`; the first of several routes
  sharing a `uid` matched; unique names; a fresh dungeon given no empty route; the first imported route
  current in each dungeon; key written before the index; a dungeon still on the key before #91 migrated
  before matching; an overwrite whose match is gone adding the route.
- **Unit (`useRouteDoc.test.tsx`).** `importRoutes` opening the page's first imported route; a replaced
  current route opened afresh; the document untouched when the page's dungeon received nothing; nothing
  done while locked; `add` unchanged.
- **Integration (`RouteImportDialog.test.tsx`, `RoutePanel.test.tsx`, `ArrivalDialog.test.tsx`).** The
  list's groups and rows; *Replace* only on a match, unticked; disabled rows with their reason; the
  count on *Import* and its disabled state; *Cancel*, Escape, the backdrop, the focus; the French
  labels. Every row of the table above; the report's lines and links; the refusal in a session; a
  `?route=` batch showing the list in place of the route card. `ArrivalDialog`'s tests pass unchanged
  after the frame moves out.
- **End-to-end (`e2e/batch.spec.ts`, new).** The real batch pasted: three rows in two groups, all
  imported, the report read, the page on its first imported route; *Open* to the other dungeon finds
  its route current, still there after a reload; the same string pasted again offers *Replace* on
  every row, and one ticked reads "replaced" in the report; a `?route=` link carrying the batch shows
  the list; the same at 375 × 812 with touch, the list inside the window's width and *Import* in view.
- **Documentation.** The README's routes section; `src/lib/mdt/__fixtures__/README.md`; the fixture
  table and the end-to-end table of `.claude/skills/testing/SKILL.md`; a line on the batch wrapper in
  `.claude/skills/mdt-pipeline/SKILL.md`'s codec section.
