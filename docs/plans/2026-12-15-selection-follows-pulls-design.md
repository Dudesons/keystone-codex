# The selection follows its pulls — design

**Goal:** in a session, a reader's selection stays on the pulls they chose when a peer adds, moves or
deletes pulls, so a pack clicked on the map goes to the pull they meant.

**Follows:** `docs/plans/2026-12-14-pull-selection-design.md` (Dudesons/keystone-codex#116), which accepted
that a peer's edit "can leave an entry naming another pull". This design removes that limit. The rest of
that design stands.

## Measured

**The defect**, on the real page, with a peer joined over the in-process channel. The route has five
pulls, each holding one pack. Pulls are named here by their place at the start.

| The reader | The peer | What the page did |
| --- | --- | --- |
| selects pull 3, then clicks a new pack on the map after the peer's edit | inserts a pull at the top | the new pack went to the former pull 2 |
| selects pulls 3 and 4 | moves an empty pull from the top to the end | the former pulls 4 and 5 were selected |
| selects the second pull and the last | deletes the last, then adds one | the added pull was selected, and current |

The first case needs one selected pull, so it predates the selection of several.

**What Y.js offers.** Tried on two synced documents:

- A pull's `Y.Map` keeps its identity through a peer's insertions and deletions, but not through a move.
  `Y.Array` has no move operation, so `movePull` deletes the pull and inserts a copy.
- A value stored in the map and copied by the move survives it, on both peers.
- When two peers move one pull at the same moment, both copies survive and carry the same value. The route
  already reads such a pair: the first copy holds the mobs, the second reads as empty.

**Stored routes.** A route is saved as an MDT string, and `openDoc` builds a document from it each time. No
document outlives its tab, so there is nothing to migrate.

## Decisions

1. **Each pull carries an id in the shared document** (approved by Damien). Two alternatives were turned
   down. Shifting positions from Y.js's insertions and deletions changes no data, but a move looks like a
   deletion followed by an insertion, so a moved pull would drop out of the selection. Leaving things as they
   are keeps packs going to the wrong pull.
2. **The selection stays a list of positions.** The panel, the menu and the map all work with positions, and
   every local action already sets the selection it wants. Only the passage from one state of the route to
   the next uses ids.
3. **A pull deleted by a peer leaves the selection for good.** So does one a peer merges into another: its
   id goes with it. If none is left, the nearest pull above the current one becomes current, or else the
   nearest below, as after the reader's own Delete. Today the pull that takes its place becomes current.

## Design

### The id

`Pull` gains `id?: string`. `makePull` gives each pull a random one, from the generator `routeStore.ts`
already uses for route ids, which it will export. `movePull` passes the moved pull's id to the copy. No other
action touches an id.

**Where it is absent:**

- a pull read from an MDT string, until a document holds it;
- the empty pull `readRoute` shows for a document that has none yet.

**Ids are unique in a route as read.** `readRoute` reads the later copies of an id under the Y.js id of their
own item, the same on every peer, as it already reads a clone in the first pull that holds it. A pull stored
without an id, by a tab of the version before this one, is read the same way. The next pull write stores
these ids, as it deletes the copies of a clone a read skips. A copy therefore keeps its id when one is then
moved past the other, or when the original is moved twice at once again. After two peers move a pull at once,
a selection follows the first copy, which holds the mobs the pull had. Mobs that one of the two added to their
own copy before hearing of the other stay in that copy, which may be the second.

**The id never leaves the document.** `pullsToLua` writes a pull's clones and colour, and nothing else.

### Following

`src/lib/pullSelection.ts` gains one pure function:

```ts
/** The selection once the route goes from the pulls `before` to the pulls `after`. */
followPulls(selection: number[], before: Pull[], after: Pull[]): number[]
```

- **No id in common:** another route is on screen, opened, imported or received on joining. The positions
  stay as they are, as today.
- **Otherwise, each entry goes where its pull went**, in the same click order. An entry whose pull is gone is
  dropped.
- **Nothing left:** decision 3.

The result never names a pull twice.

### Holding it

A hook, `src/routes/usePullSelection.ts`, takes the route's pulls and returns the selection and its setter. It
holds the list together with the pulls it was made on.

- **The setter** stores the list alone. The next render ties it to the pulls then on screen, so a local action
  that edits the route and sets the selection in one event is tied to the edited route.
- **On a render with other pulls**, the hook passes the list through `followPulls` and stores the result,
  while rendering, so no commit shows the old positions.
- **`withinRoute` still applies at the read**, not to the stored list. A route just opened reaches the screen
  one render after the selection naming its last pull, and the two routes share no id, so the stored
  position survives until then. From the next edit of that route on, `followPulls` starts from the list as
  `withinRoute` shows it: a position left past the end would otherwise name the next pull a peer adds. A room
  whose route nobody has edited yet holds no pull, and the empty one on screen has no id: its first edit is
  another route's arrival, and a position left past the end then names the last pull.

`DungeonPage` replaces its state and its call to `withinRoute` with this hook. `RoutePanel`, `PullMenu` and the
map do not change.

### What the reader sees

- The highlight and the current pull move with their pulls, after a pause too: a paused session keeps its
  document.
- The pull menu still closes when a peer changes the pulls. `RoutePanel` compares what the rows hold, ids now
  included, so it also closes when two identical pulls trade places.
- Joining or leaving a session still keeps the current pull alone.

### Cost

One short string per pull in the shared document, five source files changed and one added. A peer on the
version before this one can join: it ignores the ids, and the pulls it writes get theirs from the tabs of this
version. A selected pull it moves leaves the selection, and can be selected again.

### Not in this pull request

- **A row dragged in the list, or hovered, while a peer edits.** Both are positions too. They last as long as
  one gesture.
- **An open briefing.** It stays on its row when a peer's edit moves its pull, as it does today.
- **The order of two selected pulls in the list.** Entries follow pulls and keep their click order.
- **Undo for pull actions** (Dudesons/keystone-codex#105).

## Testing

- **Unit (`pullSelection.test.ts`), `followPulls`:** an insertion above and below; a move of a selected pull,
  and of another one across it; a deletion of a selected pull that is not current, of the current one, and of
  every selected one, with a pull left above and with none; no id in common, with a position past the end; the empty
  pull of a document that holds none; click order kept.
- **Unit (`useRouteDoc.test.tsx`), with two synced documents:** both read the same ids; an id survives a move,
  a recolour and an insertion; two pulls never share one, after two peers move the same pull at once; the copy
  that holds the mobs keeps the id; a copy keeps its id when they do it again; a pull stored without an id
  gets one, the same for both.
- **Unit (codec):** a route with ids and the same route without them give the same MDT table.
- **Integration (`DungeonPage.test.tsx`), with a real peer:** the three measured cases; a peer merging a
  selected pull away; a pause during which the peer reorders the route. The existing tests on opening a longer
  route, on joining and on leaving stay as they are.
- **End-to-end (`e2e/pull-selection.spec.ts`):** two browsers in a session, the reader's at 375 × 812 and the
  peer's at 1280 × 720. The peer inserts a pull above the reader's, and the reader's next tap on the map feeds
  the pull they had selected.

The README's sentence on sessions says that a selection stays on its pulls when somebody else edits the route.
The coverage table of `.claude/skills/testing/SKILL.md` names what the scenario adds.
