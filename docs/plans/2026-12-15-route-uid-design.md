# A uid on every exported route — design

**Goal:** importing a route again, after changing it here, makes MDT offer *Overwrite* instead of
adding "Route 2" beside the old one. The same string pasted back into this codex offers *Replace*.

**Tracks:** #110, which decision 4 of `docs/plans/2026-12-14-multi-route-export-design.md` left open.

## Measured

MDT read at `ptr-12.2`, in the read-only clone at `C:/Users/damien/claude_perso/mdt-ptr-12.2`.

**Where MDT gives one.** `GenerateUniqueID(11)` draws 11 characters of `uidCharacters`
(`Modules/Transmission.lua:9`, `488-495`): the 26 lowercase letters, the 26 capitals, the 10 digits and
the two parentheses, 64 in all. `SetUniqueID` (`Transmission.lua:497-517`) gives one to a preset that
has none, and never replaces one. Both exports call it on the **stored** preset, not on the copy they
write: the single one (`OpenExportDialog`, `Modules/PresetDialogs.lua:224-259`) and the batch one
(`GetRouteExportData`, `Modules/RouteBatch.lua:136-144`). A preset therefore keeps the uid of its first
export.

**What MDT does with one.** `ImportPreset` (`Modules/Presets.lua:402-520`) looks for the uid among the
dungeon's presets. A match opens *Overwrite* / *Make copy*. With no match the preset is added **with**
its uid, which is what makes the next import of the same route a match. The batch import does the same
(`RouteBatch.lua:209-230`). A copied preset loses its uid (`Presets.lua:342-360`).

**Ours.**

- `routeToLua` writes `route.uid` when there is one, over the preset it starts from (`source`).
- `readRoute` never fills `uid`, so a uid leaves here only inside `source`: an imported route keeps its
  own, and a route made here has none.
- Every update of the document is saved as the current route's string, except a guest's. A uid written
  to storage alone would therefore be lost at the next edit of the route on screen.
- Our import already matches on the uid (`findStoredMatch`) and offers *Replace*.

## Decisions

Taken with Damien, 2026-12-15.

1. **A route gets its uid at its first export and keeps it.** The three exports count: *Copy MDT
   string*, *Copy a link to this route* and *Copy several…*. Nothing is given before an export.
2. **In a session the uid belongs to the room's route, and any participant's export may give it**, a
   guest's included. Every copy of the route then carries one uid. A guest can already change
   everything else in the route.
3. **A duplicate and a cleared route have none**: each is another route. An import brings its own, or
   none.
4. **No author and no `addonVersion`.** The codex knows no character to name, and MDT's import reads
   neither: a route without an author is listed with the player's own (`Modules/SidebarModel.lua:443-451`).

## Design

### The uid itself

`newUid()` in `src/lib/mdt/routeStore.ts`, beside `randomId()`: 11 characters of MDT's alphabet. 64
divides 256, so every character is equally likely. MDT also checks its stored presets for a collision;
64^11 possible values make that check worthless here, and it is left out.

### The route on screen: the shared document

`Route.uid` is read from the document as `difficulty` is: what the document holds, else what `source`
carries. `RouteActions` gains `ensureUid(): string`. It returns the route's uid, after writing one to
the document when there is none. The write carries no origin, so Ctrl+Z never takes it back, and it
goes through the save and the session as any edit does.

**The key names the preset it belongs to**, `uid@<tag of source>`, as `drawings` and `markers` do
(`adoptedKey`). `difficulty`'s plain key would not do: an import deletes only what it has seen, so a
uid given by a peer at the same moment would survive it, and the imported route would leave under the
uid of the route it replaced. MDT would then offer to overwrite the wrong one. Under its own key that
uid is never read again (#102). `importRoute` and `reset` also delete the keys they have seen.

**A guest who has received nothing writes nothing.** Until the room's route arrives, a guest's document
is empty, and a uid written there could later win over the one the room already has. The panel knows
this state: a guest, not synced, with no clone in the route. It counts a paused guest too, unlike the
"fetching the route" notice. The string then leaves without a uid.

### The other stored routes

`withStoredUid(slug, route)` in `routeStore.ts` returns the string to export for a route of the export
list. It reads the stored string again, since another tab or a peer may have changed it while the list
was open. A string with a uid is returned as it is. Otherwise the uid is added to its table, written
back under the same key with the same deflate variant, and returned. A route deleted meanwhile from
another tab leaves as the list read it, and is not written back: a key brings a route back to the
list. A refused write (quota) does not stop the copy.

*Copy several…* calls `ensureUid` first when the reader's own route on screen is ticked, so that its
uid is in the document. `withStoredUid` then finds it in storage. A guest's own routes are not on
screen and only go through storage. `RouteExportDialog` hands back the ticked routes with their dungeon
instead of their strings, and `encodeRoutes` is unchanged.

### A copy of the room's route

*Keep a copy* keeps the room's uid, as MDT keeps the uid of a route it receives. When one of the
reader's routes already has that uid, the copy is kept without it: the rule `importRoutes` applies to a
route added beside its match. Two stored routes with one uid would be worse than a missing one: a batch
carrying both loses the second at the import, here (`decodeRoutes`) and in MDT
(`RouteBatch.lua:254-259`).

## Limits

- A route already in MDT without a uid is added once more, then recognised.
- Two participants who each make the route's very first export before hearing of the other's copy two
  different uids. The room settles on one, so one of the two strings is not recognised later.
- Pasting one's own route A into a session hosted on route B leaves both stored with A's uid, since the
  room's route is now a version of A. That is already so for a string from MDT.

## Testing

TDD throughout.

- **`routeStore.test.ts`:** the shape of a uid; `withStoredUid` on a route with and without one, its
  table otherwise unchanged, its deflate variant kept, a route deleted meanwhile, a refused write.
- **`useRouteDoc.test.tsx`:**
  - a uid is given once, exported, kept across edits and a reload, and outside undo;
  - an imported uid is kept and nothing is written;
  - an import and a reset drop it, also when a peer gives one at the same moment;
  - guest and host share it, and the host's storage holds it;
  - two first exports made at once settle on one;
  - duplicating drops it; a guest's second copy drops it.
- **`RoutePanel.test.tsx`:** each export carries the uid the document gives; a guest with an empty
  document asks for none.
- **`DungeonPage.test.tsx`, real panel and real document:** *Copy several…* gives the open route a uid
  that survives the next edit.
- **End to end, `e2e/route-uid.spec.ts`:** a route copied, changed and copied again keeps its uid, and
  pasting it back offers *Replace*; a guest's copy and the host's carry one uid, through the relay.

**What no test here proves:** that MDT shows *Overwrite*. Damien checks it in the game.

## Docs

`README.md` (routes), `.claude/skills/mdt-pipeline/SKILL.md` (what an export adds) and
`.claude/skills/testing/SKILL.md` (coverage).
