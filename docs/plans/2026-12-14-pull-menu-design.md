# Merge, insert and clear pulls — design

**Goal:** a pull's row offers MDT's pull menu: insert an empty pull before or after it, merge it
into its neighbour, clear it. Every peer in a session sees the result, and the exported string
carries it to MDT.

**Tracks:** Dudesons/keystone-codex#89.

## Measured

MDT read at `ptr-12.2` (`c5c9ceb`), in the read-only clone at `C:/Users/damien/claude_perso/mdt-ptr-12.2`.

**The menu.** `Model.PullMenuItems` (`Modules/SidebarModel.lua:376-403`) builds it. For one pull:
Move up, Move down, Insert before, Insert after, Merge up, Merge down, a separator, Clear Pull,
Reset Preset, Delete. Move up and Merge up are left out on the first pull, Move down and Merge down
on the last (`SidebarModel.lua:390-397`). For several selected pulls, a shorter list acts on the
selection (`SidebarModel.lua:379-388`).

**Merge.** Merge up on pull *i* calls `MergePulls({ i, i-1 }, i-1)`, Merge down
`MergePulls({ i, i+1 }, i+1)` (`Modules/Sidebar.lua:199-205`). The merge of a selection puts the
right-clicked pull last in the list (`Sidebar.lua:207-213`). `PresetsMergePulls`
(`Modules/Pulls.lua:212-270`) walks the list in order: it unites the clones mob by mob
(`Pulls.lua:234-250`), copies every other key (the colour among them) over the previous one
(`Pulls.lua:251-256`), and deletes each pull it has read. The merged pull goes back in at the
destination, less the pulls removed above it (`Pulls.lua:263-269`). Worked through for a pair of
neighbours, both directions leave the merged pull where the upper of the two was, and it keeps the
destination's keys, its colour included: the destination comes last. MDT then selects the merged
pull (`Pulls.lua:399-403`).

**Insert.** Insert before *i* is `AddPull(i)`, Insert after `AddPull(i+1)` (`Sidebar.lua:191-198`):
an empty table inserted at that index, then selected (`Pulls.lua:193-202`, `327-331`).

**Clear.** `ClearPull` wipes the pull's table, its colour included, then selects it
(`Pulls.lua:334-340`). With automatic colouring on, MDT colours a pull by its position
(`Pulls.lua:158`) and recolours an export the same way (`Pulls.lua:180-191`), so a stored colour
matters only to a route whose automatic colouring is off.

**The map.** Dragging a pull's label onto another pull merges the two
(`Modules/PullLabels.lua:437-479`, `591-602`). Our map's pull numbers take no pointer events
(`src/components/map/DungeonMap.tsx:510-526`); only the outline does, and a click on it selects the
pull.

**`value.selection`.** All three real exports in `src/lib/mdt/__fixtures__/` carry it: `{5}` beside
`currentPull = 5`, `{10}` beside `10`, `{1}` beside `1`. MDT reads the current pull from the
selection's last entry, not from `currentPull` (`Pulls.lua:78-81`). Loading a preset corrects a
`currentPull` that names no pull (`Modules/Presets.lua:204-210`) but never the selection. Our export
writes `currentPull = 1` (`src/lib/mdt/route.ts:171`) and lets `selection` ride through, so a route
whose pulls were deleted can already leave with a selection naming a pull that is gone. Merging
would make that common. What MDT does with such a selection has not been measured in game.

**Ours.** The route document offers `addPull` (at the end), `removePull`, `movePull`,
`toggleClones` (`src/lib/mdt/useRouteDoc.ts:692-734`) and `reset` (`useRouteDoc.ts:793-812`). None
carries an undo origin, so none is in Ctrl+Z's history (`useRouteDoc.ts:83-97`).

## Decisions

Damien decided each of these during brainstorming.

1. **The single-pull entries only.** Merge up, Merge down, Insert before, Insert after, Clear.
   Selecting several pulls and dragging a pull's number on the map are left to an issue of their
   own: the first needs a selection model and Ctrl and Shift, which a phone lacks; the second needs
   the map's numbers to take pointer events, and a drag that does not fight the map's pan.
2. **The menu opens from the row.** A `⋯` button in the row's footer, on click or tap, and a
   right-click anywhere on the row, as in MDT. The map is unchanged.
3. **A merged pull keeps its destination's colour,** as MDT's does.
4. **`value.selection` is written as `{1}`** on export, beside the `currentPull = 1` already written.
5. **The new actions stay out of the undo history,** as Delete, Move and Add are. Undoing pull
   actions, if wanted, covers all of them at once in an issue of its own.

## Design

### The document's actions

```ts
addPull(at?: number): void
mergePull(from: number, into: number): void
clearPull(index: number): void
```

- **`mergePull(from, into)`** pushes `from`'s clones into `into`'s `Y.Array`, then deletes `from`,
  in one transaction. Nothing happens when either index is out of range or the two are equal. The
  destination keeps its own `Y.Map`, so its colour stays, as decision 3 wants, with no code to pick
  one. Deleting `from` moves the destination into the upper of the two positions, exactly where MDT
  puts the merged pull. The menu passes `into = from ± 1`. Any two indices work, so a drag on the
  map could merge with the same call.
- **`addPull(at?)`** inserts an empty pull at `at`, at the end by default: MDT's `AddPull(index)`.
  The menu's Insert before *i* is `addPull(i)`, Insert after is `addPull(i + 1)`. An out-of-range
  `at` is clamped to the list.
- **`clearPull(index)`** deletes every clone from the pull's `Y.Array` in place. The pull keeps its
  colour and its position. MDT wipes the colour too, but with automatic colouring it recolours the
  pull by position anyway.

`withPulls` wraps all three, as it wraps the existing actions: no origin, so no undo step.

**Rejected: rebuilding the merged pull.** Deleting both pulls and inserting a fresh one, as
`movePull` must, would drop whatever a peer adds to either pull at the same moment, and two peers
merging the same pair at once would leave two merged pulls instead of one.

### An inserted pull's colour

`insertColor(colors: string[], at: number): string`, a pure function in `route.ts`, given the
current pulls' colours in order: the first colour of `PULL_COLORS`, starting from `nextColor(at)`
and wrapping, that neither `colors[at - 1]` (the pull before) nor `colors[at]` (the pull pushed
down) already is. `nextColor(at)` alone would hand Insert before the very colour of the pull it pushes
down, and the map would draw two neighbouring outlines alike. At the end of a route coloured by
position, the rule gives what `addPull` gives today, `nextColor(length)`. The palette holds 15
colours and a pull has at most 2 neighbours, so the rule always finds one.

### One clone, one pull, whatever the peers do

Two people clicking Merge down on the same pull at the same moment both push its clones into the
destination, so every clone lands there twice: the forces count it twice and the export writes it
twice. `toggleClones` can already race the same way, two peers adding one pack to a pull at once.
No write can prevent it, since each peer acts on its own state; the read can. `readRoute` keeps each
clone's first appearance only, in pull order, and drops the rest. Every peer converges on the same
document, so every peer reads the same route. `toggleClones` removes every copy of a clone it
touches from the document.

A read skips later copies of a clone; every pull write first deletes them (`dropShadowedClones`,
called by `withPulls`), so a write acts on the route as it is read. Without that, clearing,
deleting or moving the pull that shows a clone would bring its hidden copy into view, and toggling
a clone into the pull holding a hidden copy would remove it from every pull.

A preset that itself lists a clone in two pulls now shows and exports it once, in the first.

**Accepted, and documented beside `mergePull`:** A merging pull 2 down while B merges pull 3 up,
at the same moment. Each deletes the pull the other was pouring clones into, and the mobs of both
pulls are lost. It is the same family as a peer deleting a pull someone else is editing, which can
happen today.

### The export

`routeToLua` sets `value.selection` to `{1}` where it sets `currentPull` to 1, so the two agree, and
a selection naming a deleted or merged pull cannot leave.

### The panel

- **`PullMenu`**, a component of its own in `src/components/route/`: the `⋯` button and, while open,
  the list of entries. It is a disclosure, not an ARIA menu: `aria-expanded` on the button, ordinary
  buttons in a list, Tab between them. `role="menu"` would promise arrow-key navigation.
- **Entries**, in MDT's order: Insert before, Insert after, Merge up (not on the first pull), Merge
  down (not on the last), a separator, Clear pull. Move up, Move down and Delete stay where they are
  in the row's footer; Reset Preset is the import section's Clear button.
- **Opening.** The `⋯` button toggles the row's menu. `onContextMenu` on the row opens the same
  menu and prevents the browser's own. `RoutePanel` holds `menuFor: number | null`, so one menu is
  open at a time.
- **Closing.** Choosing an entry, Escape (focus goes back to `⋯`), a pointer press outside the menu,
  or opening another row's menu.
- **Layout.** Absolutely positioned under the button, right-aligned to it, inside a `relative`
  wrapper around the button. The panel is a scrolling aside on every layout (`DungeonPage.tsx:713-717`), so the
  menu overlaps the sections below rather than being cut off. Focus goes to the first entry on
  opening. A click in the menu stops at the menu, so the row's own click does not overwrite the
  current pull chosen below.
- **The current pull after an action** follows MDT's selection: the merged pull,
  `min(from, into)`; the inserted pull, *i* or *i + 1*; the cleared pull, *i*.
- **Strings**, in `en.ts` and `fr.ts`: the `⋯` button's accessible name and the five entries.

### Not changed

- The map. Its numbers stay inert.
- A peer's current pull is an index into the list, local to that peer. Another peer's insert,
  merge, delete or move can leave it naming a different pull, as delete and move already can today.
  `toggleClones` clamps it to the list, so nothing breaks.
- The undo history, and the `#97` work on it.

## Testing

- **Unit (`route.test.ts`).** `insertColor`: before, after and between neighbours, never either
  neighbour's colour; at the end of a route coloured by position, `nextColor(length)`; wrapping past
  the palette's end. `routeToLua`: the real export `real-export-strokes.txt` (`selection = {10}`,
  14 pulls) leaves with `selection = {1}`.
- **Unit (`useRouteDoc.test.tsx`).**
  - `mergePull` up and down: the merged pull's position, the destination's colour, both pulls'
    clones; nothing for an out-of-range index or `from === into`.
  - `addPull(at)` before, after and at the end, with its colour; `clearPull` keeping colour and
    position.
  - Two synced documents: each action reaches the other; a clone a peer adds to the destination
    during a merge survives it; two peers merging the same pull at once leave every clone counted
    once; `toggleClones` on a clone read once removes every copy of it.
- **Integration (`RoutePanel.test.tsx`).** `⋯` and a right-click open the menu; Merge up is absent
  on the first pull and Merge down on the last; each entry calls its action with the right
  arguments and moves the current pull; Escape and a press outside close the menu; the French
  labels.
- **End-to-end (`e2e/pulls.spec.ts`, after `e2e/markers.spec.ts`).** Two browsers in a session,
  the real export imported. One merges, inserts and clears; the other sees each result, as a pull
  count and each row's mobs. The first copies the MDT string; a third browser imports it and finds
  the same pulls.
- **In game (Damien).** Import the copied string into MDT 12.2 after a merge, an insert and a
  clear: the same pulls, the same mobs in each, pull 1 selected, no Lua error. The pull request
  spells out the steps.
