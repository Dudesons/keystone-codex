# Select several pulls — design

**Goal:** a reader selects several pulls in the route panel, by mouse or by touch, and merges,
clears or deletes them at once from the pull menu, as in MDT.

**Tracks:** Dudesons/keystone-codex#104, first of two pull requests. The second brings the other half
of the issue, merging by dragging a pull's number on the map, with a design of its own.

## Measured

MDT read at `ptr-12.2` (`c5c9ceb`), in the read-only clone at `C:/Users/damien/claude_perso/mdt-ptr-12.2`.
Nothing here was tried in game.

**The selection.** `Selection.Click` (`MythicDungeonTools_UI/Kit/Pure/Selection.lua:37-63`) is a pure
function from a selection and a click to a selection. Entries keep click order, and the last is the
anchor of a Shift range.

- A plain click selects the pull alone.
- Ctrl+click appends the pull, or removes it if it was selected.
- Shift+click extends the selection: it walks from the anchor to the clicked pull and appends each
  index not already there. From `{1, 5}`, Shift+click on 3 gives `{1, 5, 4, 3}`.
- A right-click on a selected pull keeps the selection. On another pull it selects that pull alone if
  one pull was selected, and appends it if several were.

**The current pull.** `GetCurrentPull` returns the selection's last entry (`Modules/Pulls.lua:78-81`),
but a mob clicked on the map goes to `value.currentPull` (`Modules/DungeonEnemies.lua:415`, `962`).
The two part ways after a Ctrl+click that removes a pull, which changes the selection alone
(`Modules/Sidebar.lua:251-254`): the next mob goes to a pull no longer selected.

**The display.** MDT's list paints every selected row alike (`MythicDungeonTools_UI/Kit/List.lua:179`).
Its map brightens the current pull only (`Modules/PullOutlines.lua:130-131`, `201`).

**The menu.** With several pulls selected (`Modules/SidebarModel.lua:379-388`): Insert before, Insert
after, Merge, a separator, Clear Pulls, Reset Route, Delete. Each leaves one pull selected.

- **Merge** pours every selected pull into the clicked one (`Sidebar.lua:207-213`). The result sits at
  the clicked pull's index less the number of selected pulls above it, and keeps the clicked pull's
  colour (`Pulls.lua:212-270`).
- **Clear Pulls** clears each selected pull in click order and selects each in turn, so the last
  entry stays selected (`Pulls.lua:334-340`).
- **Delete** removes every selected pull except the last one remaining: with every pull selected, the
  list's last pull survives. It then selects the nearest unselected pull above the clicked one, or
  else the nearest below (`SidebarModel.lua:331-352`).

**`value.selection` on import.** MDT ignores it. `finishImport` calls `UpdateMap`
(`Modules/Presets.lua:427`), which selects `value.currentPull` alone (`Modules/MapView.lua:613`).

**Ours.** `DungeonPage` holds `currentPull`, a number local to the reader. `RoutePanel` sets it from
every pull action and from every route opened or imported. The map's `toggleClones` reads it. The map
does not mark the current pull.

## Decisions

Damien decided each of these during brainstorming.

1. **Two pull requests**, the selection first. In MDT too the two features are independent: dragging a
   label merges the dragged pull alone, whatever is selected.
2. **A button makes the selection reachable without Ctrl and Shift.** A phone has neither, and a long
   press already opens the pull menu there.
3. **The current pull is the selection's last entry, always.** MDT's stale case is not reproduced. The
   list shows the current pull apart from the other selected ones, since the map does not show it.
4. **The selection is local**, as the current pull is, and the export still writes `{1}`. The string
   carries the route rather than one reader's view of it, and MDT would drop a selection anyway.
5. **Opening the menu on a row outside a multiple selection adds the row to it**, as in MDT.

## Design

### The selection

`DungeonPage` holds `selection: number[]` in place of `currentPull`: the selected pulls in click order,
the current one last. It starts at `[0]` and is never empty.

`src/lib/pullSelection.ts` holds the logic, as pure functions:

```ts
/** The selection after a click on pull `index`. */
clickPull(selection: number[], index: number, mods: { toggle: boolean; range: boolean }): number[]
/** The selection once the menu opens on pull `index`. */
openMenuOn(selection: number[], index: number): number[]
/** The entries that still name a pull; the last pull when none does. */
withinRoute(selection: number[], count: number): number[]
/** The pull selected after `selection` is merged into `into`. */
pullAfterMerge(selection: number[], into: number): number
/** The pull selected after `selection` is deleted from the menu of pull `anchor`. */
pullAfterDelete(selection: number[], anchor: number, count: number): number
```

- **`clickPull`** ports `Selection.Click`. `toggle` is Ctrl or Cmd, `range` is Shift, and `toggle` wins
  when both are held, as in MDT. One difference: toggling the only selected pull keeps it, so that the
  selection is never empty. MDT empties it, then refills it with the same pull (`Pulls.lua:406-407`).
- **`withinRoute`** covers a peer who deletes pulls. `DungeonPage` applies it once, when it reads the
  state, so the panel and the map never see an index past the end.

A peer's insert, delete or move can leave an entry naming another pull, as it can for the current pull
today. The rows show what is selected, and the menu closes when the number of pulls changes, so the
reader sees the selection before acting on it.

**Back to one pull.** Every place that sets the current pull today selects that pull alone: `+ Pull`,
▲, ▼, the row's Delete, dragging a row, the menu's entries, a click on a pull's outline, and a route
opened, imported or cleared. Joining or leaving a session keeps the current pull alone, since the route
on screen may be another one.

### The panel

`RoutePanel` takes `selection` and `onSelectionChange` in place of `currentPull` and
`onCurrentPullChange`.

- **Rows.** The current row keeps its gold border and gold fill. The other selected rows take the gold
  border without the fill. Each selected row carries `data-selected`, and the current one
  `aria-current="true"`.
- **Clicks.** A row's click goes through `clickPull`. A press with Shift held is kept from the browser,
  which would otherwise select the text between the two rows.
- **`Select several`**, a button with `aria-pressed` in the Pulls header. While it is on, a click or a
  tap toggles the row, as Ctrl+click does. Choosing a menu entry turns it off. Turning it off by hand
  keeps the selection. Its name is not *Select*, which the map's toolbar already uses for its tool.
- **The hint** under the list says *the current pull* where it said *the selected pull*, and names
  Ctrl+click and Shift+click.

### The menu

`PullMenu` takes `several`, true when at least two pulls are selected, its row among them. The entries
are then Insert before, Insert after, Merge, a separator, Clear pulls and Delete. With one pull
selected, the menu is unchanged.

- **Reset Route is left out**, as it is from the single menu: it is the import section's Clear button.
- **Delete is in this menu only.** For one pull, it is already a button on the row. The row's buttons
  still act on their own row.
- **Opening** the menu, from `⋯` or a right-click, first passes the selection through `openMenuOn`. With
  one pull selected, opening the menu on another row therefore selects that row, as in MDT.

| Entry | Document | Selected afterwards |
| --- | --- | --- |
| Insert before *i* | `addPull(i)` | *i* |
| Insert after *i* | `addPull(i + 1)` | *i + 1* |
| Merge | `mergePulls(the others, i)` | `pullAfterMerge(selection, i)` |
| Clear pulls | `clearPulls(selection)` | the last entry |
| Delete | `removePulls(selection)` | `pullAfterDelete(selection, i, count)` |

The French labels are MDT's own (`Locales/frFR.lua:651-662`): *Fusionner*, *Effacer les pulls*,
*Supprimer*.

### The document's actions

```ts
mergePulls(from: number[], into: number): void
clearPulls(indices: number[]): void
removePulls(indices: number[]): void
```

Each is one `withPulls` transaction, so a peer receives one update and never a half-made merge. A loop
over the single actions would send one update per pull, and each deletion would shift the indices the
next call uses. Indices outside the list, and duplicates, are ignored.

- **`mergePulls`** pushes each pull's clones into `into`'s own `Y.Array`, then deletes the others from
  the highest index down. The destination keeps its `Y.Map`, so its colour stays, and so does a pack a
  peer adds to it meanwhile. It does nothing if `into` is outside the list.
- **`removePulls`** keeps the list's last pull when asked to delete every pull, as MDT does.

`mergePull(from, into)` becomes `mergePulls([from], into)`, and `clearPull(index)` becomes
`clearPulls([index])`. **`removePull` stays as it is.** Deleting a route's only pull from its row leaves
an empty pull today, whereas `removePulls` would keep the pull as it was.

None of them carries an undo origin, so none is in Ctrl+Z's history, as for every pull action (#105).

### Not in this pull request

- Dragging a pull's number on the map onto another: the second pull request for #104.
- Dragging several selected rows as one block, which MDT's list does
  (`MythicDungeonTools_UI/Kit/List.lua:396-401`) and the issue does not ask for.
- Showing peers each other's selection.

## Testing

- **Unit (`pullSelection.test.ts`).**
  - `clickPull`: plain; toggle on, off, and on the only selected pull; a range up, down, over pulls
    already selected, and ending on a selected pull.
  - `openMenuOn`: a selected row; another row with one pull selected, and with several.
  - `withinRoute`: entries past the end dropped; none left.
  - `pullAfterMerge`: selected pulls above and below the destination.
  - `pullAfterDelete`: the nearest pull above, below, and with every pull selected.
- **Unit (`useRouteDoc.test.tsx`).**
  - `mergePulls`: the merged pull's place, colour and clones, with sources above and below it; nothing
    for a destination outside the list; indices outside the list and duplicates ignored.
  - `clearPulls`: colours and places kept.
  - `removePulls`: several pulls; every pull, whose last one survives.
  - Two synced documents: each action reaches the peer in one update; a pack a peer adds to the
    destination during a merge survives.
- **Integration.**
  - `PullMenu.test.tsx`: the entries with one pull and with several, in English and in French.
  - `RoutePanel.test.tsx`: Ctrl, Cmd and Shift clicks; *Select several* on, used, turned off by hand
    and by a menu entry; the two row styles; each entry's arguments and the selection after it; the
    menu opened on a row outside the selection.
  - `DungeonPage.test.tsx`: a mob clicked on the map goes to the selection's last pull; a click on an
    outline selects one pull; a selection survives a peer's deletion without naming a missing pull.
- **End-to-end (`e2e/pull-selection.spec.ts`).**
  - 1280 × 720, with a mouse: two browsers in a session. One selects with Ctrl+click and Shift+click
    and merges; the other sees the result. A third browser imports the copied MDT string and finds the
    same pulls.
  - 375 × 812, with touch: *Select several*, two taps, then Clear pulls and Delete from `⋯`, with the
    menu inside the screen.
- **In game (Damien).** Import a string copied after a merge of three pulls and a deletion of two: the
  same pulls, the same mobs in each, no Lua error. The pull request spells out the steps.

The README's route section and the coverage table of `.claude/skills/testing/SKILL.md` change with
the code.
