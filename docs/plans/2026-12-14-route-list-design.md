# Several routes per dungeon — design

**Goal:** a reader keeps a list of routes for each dungeon, as MDT does: create, rename, duplicate,
switch between and delete them, and find them again after a reload. The route saved before this
change is the first entry of the list. Sharing a route in a session still works, and leaving the
session gives the reader their own routes back.

**Tracks:** Dudesons/keystone-codex#91.

## Measured

MDT read at `ptr-12.2` (`c5c9ceb`), in the read-only clone at `C:/Users/damien/claude_perso/mdt-ptr-12.2`.

**The list.** Each dungeon starts with a route named "Default" and a placeholder, `<New Preset>`,
whose `value` is `0`; `currentPreset` is `1` (`Core/SavedVariables.lua:77-88`). New routes go in
before the placeholder, so at the end of the list, unless the player's `newRoutesOnTop` setting puts
them second (`Modules/Presets.lua:328-334`). The Default route
cannot be deleted (`Presets.lua:256`), so the list is never empty.

**A route's menu** offers Rename, Duplicate, Export and Delete, and a delete of several routes at once
(`Modules/Sidebar.lua:416-446`). Any entry first switches to the route it was opened on
(`Sidebar.lua:371-374`), so each acts on the current route.

- **New** asks for a name, offered as "Route N", and a starting point, Empty or any existing route
  (`Modules/PresetDialogs.lua:129-169`). `CreateNewPreset` copies the starting point with the new
  name and `uid = nil`, or starts from `{ text, value = {} }`, and makes the new route current
  (`Presets.lua:342-360`).
- **Duplicate** is New with the current route as starting point (`Sidebar.lua:167`).
- **Rename** and New refuse the literal `<New Preset>` and a name another route of the dungeon
  already has (`SanitizePresetName`, `Presets.lua:362-376`). Nothing else is checked.
- **Delete** asks "Delete %s?" (`PresetDialogs.lua:261-270`), removes the current route and makes
  the route above it current (`Presets.lua:254-260`). It is disabled on the Default route and
  during a live session (`Sidebar.lua:443`).

**Import** first switches to the string's dungeon, then looks for a route of that dungeon with the
same `uid` (`Presets.lua:402-424`). With none, the route is added with its uid, under a name made
unique by appending " 2", " 3" (`Presets.lua:466-482`). With one, a dialog asks Overwrite, Make copy
or Cancel (`Presets.lua:495-520`). Either way the imported route becomes current.

**`uid`.** Eleven characters drawn by `GenerateUniqueID` (`Modules/Transmission.lua:488-495`), set
only where none exists (`Transmission.lua:497-517`): on export, on import, when a live session
starts. A new or duplicated route has none until then (`Presets.lua:350`). The whole preset table is
serialised, so the exported string carries it.

**Live sessions.** A joiner receives the host's route through `ImportPreset(preset, true)`
(`Transmission.lua:140-149`): it is added to the joiner's list, or matched by uid. Switching to
another route during the session is allowed, and a menu entry returns to the live one
(`Presets.lua:105-111`). Ending the session clears flags and touches no route
(`Modules/LiveSession.lua:39-50`): the received route stays in the list.

**Ours.** One route per dungeon, saved as an MDT string under `midnight-codex:route:<slug>`
(`src/lib/mdt/useRouteDoc.ts:47`) on every document update (`useRouteDoc.ts:565-578`). Joining
someone else's room copies it to `<key>:stashed` (`useRouteDoc.ts:956-962`); leaving puts it back
(`useRouteDoc.ts:1004-1020`), and so does the next mount after a tab closed mid-session
(`useRouteDoc.ts:383-399`). A saved route that does not decode is removed at mount
(`useRouteDoc.ts:401-410`). Importing, from the import box or from a link's `?route=`, replaces the
route (`src/components/route/RoutePanel.tsx:229-271`), and the link's card says so
(`src/lib/i18n/en.ts:268`). The imported string's `uid` rides through `source` and leaves in the
export unchanged (`src/lib/mdt/route.ts:181-224`).

## Decisions

Damien decided each of these during brainstorming.

1. **Storage: one key per route, and an index.** An edit rewrites its own route only.
2. **Sessions: the list is frozen, and a guest can keep a copy.** The host shares the route open,
   which goes on saving every edit, as today. A guest's room route is saved nowhere, so the guest's
   routes are never touched and there is nothing to set aside: the stash goes. A *Keep a copy*
   button adds the room's route to the guest's list.
3. **Import adds a route; no matching by `uid`.** Outside a session, an import adds the route to the
   list and opens it, under a unique name, as MDT does; a share link no longer replaces anything.
   Matching an import to a route already in the list, with MDT's Overwrite / Make copy, belongs with
   #56, whose multi-route strings MDT matches route by route, with an Overwrite box on each row
   that has a match (`Modules/RouteBatch.lua:209-245`, `247-342`).
4. **Layout: a button beside the route's name** opens the list and its actions, on a desktop and on a
   phone alike.

## Design

### Storage

```
midnight-codex:routes:<slug>        {"current":"<id>","order":["<id>", …]}
midnight-codex:routes:<slug>:<id>   the route, as an MDT string, as today
```

- **Ids** are eight characters from `[a-z0-9]`, drawn with `crypto.getRandomValues`, redrawn on a
  collision with an id of the same dungeon.
- **The index is a hint, the keys are the truth.** Reading the list scans `localStorage` for the
  dungeon's route keys. A key the index does not list is appended to the order; an id whose key is
  missing, or whose string does not decode, is dropped from the order, and an undecodable key is
  left where it is rather than deleted; a `current` that is not in the order falls back to the first
  route. What was repaired is written back. No route can become invisible: not by
  a write cut short, not by two tabs of one browser each writing its own index.
- **Write order.** A route's key is written before the index names it, and the index forgets an id
  before its key is removed.
- **A fresh dungeon** gets one empty route in memory, written on its first edit, as today: visiting
  a dungeon writes nothing.

### Migration from today's key

Whenever `midnight-codex:route:<slug>` exists at mount — once for nearly everybody, and again only
if a tab still running the previous build wrote it after the migration:

1. **The stash first, as today.** A `midnight-codex:route:<slug>:stashed` that decodes is the
   reader's own route, set aside in a session the tab was closed during; the key beside it holds the
   room's route, which today's mount discards, and so does this one. A stash that does not decode is
   discarded, as today.
2. **The string is copied verbatim** into a new route key, after being decoded to check it: a string
   that does not decode is discarded, as today's mount discards it.
3. **The index** names the new route. With no index yet, it is the only route and the current one;
   otherwise it is appended under a unique name.
4. **The old keys are removed last**, once the new key and the index are written.

A quota error on any write leaves the old keys in place, so the next mount tries again.

### Names

`uniqueName(name, taken)`: `name` if no route of the dungeon has it, else the first of `name 2`,
`name 3`, … that none has — MDT's suffix (`Presets.lua:466-474`), searched to the first free one,
where MDT's single pass can still hand out a duplicate. Used by import, *New route*
(`New route`, `New route 2`, …: `DEFAULT_ROUTE_NAME`, which is data and never translated), *Duplicate*
(`X 2`) and *Keep a copy*.

Renaming stays the name field it is today, and accepts a name another route has: refusing a
keystroke would make typing the name of the next one jarring. MDT refuses it (`Presets.lua:362-376`).

### The hook

`src/lib/mdt/routeStore.ts`, new, holds the storage above as plain functions over `localStorage`: read
the list (migrating and repairing), read, write and delete a route, write the index, `newRouteId`,
`uniqueName`, and a route string's name.

`useRouteDoc` gains the list beside the document:

```ts
interface RouteEntry { id: string; name: string }

interface RouteList {
  /** In order. The current route's name follows the document as it is typed. */
  entries: RouteEntry[]
  current: string
  /** True while a session is open, paused included. */
  locked: boolean
}

/** Each returns the route on screen afterwards, for the panel to pick its current pull. */
interface RouteListActions {
  open(id: string): Route
  create(): Route
  duplicate(): Route
  /** Deletes the current route, as MDT's Delete does. Does nothing to the last one left. */
  remove(): Route
  /** Adds a route from an MDT string and opens it. Refuses another dungeon's, as importRoute does. */
  add(mdtString: string): Route
  /** Adds the route on screen to the list without opening it, and returns the copy's name. */
  keepCopy(): string
}
```

- **Opening a route** seeds a fresh `Y.Doc` from its key, the way the mount seeds one today, and
  makes it current in the index. The undo manager is keyed on the document, so each route starts
  with an empty history.
- **`create`, `duplicate` and `add`** write the new route's key, append it to the order and open it.
  `duplicate` copies the document as it stands, under a unique name and without a `uid`
  (`Presets.lua:350`). `add` keeps the string's own `uid`.
- **`remove`** deletes the current route and opens the one above it, or the next one when it was the
  first.
- **Before leaving a route** for another, the document is written to its key, so every route the
  index names has a key: a fresh dungeon's first route included, though nothing was drawn on it.
- **While `locked`**, `open`, `create`, `duplicate` and `remove` do nothing, and `add` lists the
  route without opening it: opening would take the shared document away from the room. `keepCopy`
  works.
- **Saving.** The update handler writes the document to the current route's key, and adds the id to
  the index on a fresh dungeon's first edit. It writes nothing while this session is a guest's.
- `actions` — the route's own editing, objects and undo — is unchanged: `actions.importRoute` still
  loads a string into the route on screen.

### Sessions

- **Hosting** shares the open route, exactly as today: the document is the room's, and every peer's
  edits are saved to the host's route.
- **Joining as a guest** no longer copies anything aside. The room's document is saved nowhere.
- **Leaving as a guest** opens the reader's current route again from its key. The list was never
  touched, so it is as the reader left it. A tab closed mid-session needs nothing at the next mount.
- **Leaving as a host** keeps the document, as today.
- **Keep a copy**, in the session card, for a guest only: `keepCopy()`, then a message naming the
  copy. Leaving afterwards opens the route the reader had open, with the copy in the list.
- **The list is frozen** for the whole session, paused included: switching would take the shared
  route away from the room, and the room's route is not one of a guest's. Renaming stays, as the name
  is part of the shared route.

The invitation no longer promises to set the local route aside (`en.ts:289`): it says the reader's
routes stay as they are.

### Import, the share link and Clear

- **Outside a session**, the import box and a link's *Load this route* call `add`: the route joins
  the list and opens. The link's card says so; its decline button becomes *Not now*, since nothing of
  the reader's is at stake.
- **In a session**, both call `actions.importRoute`, as today: the string replaces the shared route,
  for everyone. The link's card says that instead. It is the only import a session can use, and the
  one a group leader pasting a route from MDT wants.
- **Clear** empties the route on screen, as today.

The choice is the panel's, which already words the messages by state: `RoutePanel` calls `add` when
`collab.status` is `off`, `actions.importRoute` otherwise.

### The panel

- **`RouteSwitcher`**, a component of its own in `src/components/route/`: a button beside the name
  field showing the number of routes and `▾`, with an accessible name, *Routes*. It opens a
  disclosure on the same pattern as `PullMenu`: `aria-expanded`, ordinary buttons, focus on the first
  entry on opening, closed by Escape (focus back to the button), by a press outside it, or by a
  choice.
- **Entries**: every route by name, the current one checked and `aria-current`; a separator;
  *+ New route*, whose `+` keeps it apart from a route named *New route*; *Duplicate*; *Delete…*. *Delete…* turns the bottom of the list into "Delete “X”?" with
  *Delete* and *Cancel*. It is disabled when one route is left.
- **In a session**, the button is disabled, its title saying to leave the session to change route.
- **On a phone**, the panel is the full-width route tab; the list spans the card, under the name
  row.
- **The current pull** after opening, creating, duplicating, deleting or adding is the route's last
  pull, as after an import today.
- **Strings**, in `en.ts` and `fr.ts`: the button's name and title, the five entries, the delete
  question and its two buttons, *Keep a copy* and its message, and the reworded invitation and
  link card.

### Divergences from MDT, accepted

- A duplicate is named `X 2`, not "Route N".
- Renaming accepts a name already taken.
- No search box, no reordering, no deleting several routes at once: a dungeon holds a handful of
  routes.
- A guest's route does not join the list unless kept.

### Not changed

- The MDT string: a route is saved, exported and shared exactly as today.
- `actions`, the objects, markers, undo and the code #92 is changing.
- The relay, and the room name.

## Testing

- **Unit (`routeStore.test.ts`, jsdom for `localStorage`).**
  - Migration from today's storage: the saved route becomes the only route, current, its string
    unchanged and the old key gone; a stash that decodes wins over the key beside it; a stash that
    does not decode leaves the saved route; a saved route that does not decode is discarded; a key
    written after the migration joins the list under a unique name; a failing write leaves the old
    key.
  - Repair: a key the index forgets is listed; an id without a key is dropped; a `current` not in the
    order falls back to the first; a malformed index is rebuilt from the keys.
  - `uniqueName` and `newRouteId`.
- **Unit (`useRouteDoc.test.tsx`).**
  - Create, rename, duplicate, open and delete, each surviving a remount; a duplicate without the
    `uid`; the last route not deleted; each route with its own undo history.
  - `add` opens the imported route and keeps the current one; another dungeon's string is refused.
  - A guest's session leaves every route key and the index untouched, and leaving opens the current
    route; a host's session saves to the host's route; nothing to repair after a tab closed as a
    guest; `keepCopy` lists the room's route without opening it; the list is frozen in a session.
  - The stash tests become tests of what they protected: the local route survives a session, and a
    stash left by today's build is honoured once.
- **Integration (`RouteSwitcher.test.tsx`, `RoutePanel.test.tsx`, `ArrivalDialog.test.tsx`).** The
  switcher's entries call their actions; *Delete…* asks first and is disabled with one route; the
  button is disabled in a session; Escape and a press outside close it; *Keep a copy* only for a
  guest; the import calls `add` outside a session and `importRoute` in one; the link card's wording
  in both states; the French labels.
- **End-to-end (`e2e/routes.spec.ts`, new).** A route stored as today's build stores it is listed
  after the upgrade; a second route created, renamed, duplicated, switched to and one deleted, all
  still there after a reload; the same at 375 × 812 with touch. `e2e/session.spec.ts`'s set-aside
  scenario follows the new wording, and adds a kept copy found in the list after leaving.
  `e2e/share.spec.ts`'s declined link follows *Not now*.
- **Documentation.** The README's routes and sessions sections; the end-to-end table of
  `.claude/skills/testing/SKILL.md`.
