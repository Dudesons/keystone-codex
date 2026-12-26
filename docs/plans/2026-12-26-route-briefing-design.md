# A route's briefing page — design

**Goal:** a page that lists, pull by pull, what the cards say about every mob of the route that is
open, and a link that brings a group to it.

**Tracks:** Dudesons/keystone-codex#137.

The site assembles the page from the route and the cards. No model writes or analyses anything,
nothing is fetched, and the same route and cards always give the same page.

## Measured

Read on `main` at `13065c2`.

**A pull's briefing today.** The route panel unfolds one pull at a time
(`src/components/route/RoutePanel.tsx:184`, `:729-743`). `PullMobLine` (`:861-914`) prints, for each
mob, its count and name, a tank-buster mark, a priority mark, the spells to interrupt, the
frontals, and the trap sentence. It prints no dispel: `dodge` and `soak` are left out on purpose
(`:878`), and dispels are simply not there.

**The Overview's row.** `MobRow` (`src/components/highlights/MobTable.tsx:24-80`) draws a mob's
portrait, name, threat and miniboss mark, its `prio: 1` spells as chips, and its trap sentence
folded in a `<details>` (`:55-71`). A chip carries the spell's tags, whether MDT flags it
interruptible, and its dispel types (`chipsOf`, `src/lib/highlights.ts:131-166`). `TrapText`
rewrites the trap's damage for the page's key level (`src/components/highlights/TrapText.tsx:22-26`).

**The Overview is a shortlist.** A mob gets a row only with a `prio: 1` spell and a threat of
`medium` or above, or a rank (`earnsARow`, `highlights.ts:114`). `getHighlights` builds the row's
object twice, once for a boss and once for a shortlisted mob (`highlights.ts:237-246`, `:253-262`).

**Why dispels matter here.** Two of the eight dungeon summaries name a dispel as the dungeon's main
answer: King's Rest ("the answer is usually a dispel rather than a kick") and Voidscar Arena
("soothes are a rotation here, not a reaction"), in their `_dungeon.md`.

**A pull's mobs.** `RoutePanel` groups a pull's clones into distinct mobs with a unit count
(`RoutePanel.tsx:285`), keyed by MDT's enemy entry and not by npc id: MDT lists an npc id several
times when its units cast different spells (`src/lib/indicators.ts:64-67`). A clone the dungeon's
data does not know is skipped.

**Who holds the route.** `DungeonView` alone (`src/routes/DungeonPage.tsx:61`), through
`useRouteDoc`. A guest's copy of a room's route is saved nowhere on their side
(`src/lib/mdt/useRouteDoc.ts:849`), so only that component can show it.

**A route's link.** `routeLink` builds `…#/d/<slug>/route?route=<string>`
(`RoutePanel.tsx:113`); the panel's button copies it and warns past `LINK_LIMIT`, 1900 characters,
because Discord caps a message at 2000 (`:117-127`, `:439-454`). On arrival, `DungeonView` holds the
string as `pendingRoute` (`DungeonPage.tsx:80-82`), sends any other tab's address to the route one
(`:90-101`), and the panel offers the import. Once it succeeds, `routeLoaded` navigates to
`/d/<slug>/route` (`:111-113`).

**The page's layout.** In route mode: a left column of drawing tools and the mob card
(`DungeonPage.tsx:615-669`), the map (`:670-731`), the route panel (`:733-787`). Below the docking
widths, `switchViews` and `inFront` decide what the switch bar offers and what is in front
(`src/lib/docking.ts:37-53`).

## Decisions

Damien decided each of these during brainstorming.

1. **The page is the deliverable.** It is read on the site. Nothing is copied as text: what goes
   into a chat is the link. A text form can come later if a group asks for it.
2. **A briefing link adds the route.** It carries the route as a route link does and goes through
   the import offer that exists; the reader then stays on the briefing. No read-only route.
3. **A pull shows the Overview's rows.** Count, threat, `prio: 1` chips with their tags and dispel
   types, trap. Tips scoped to a pack are left out: the codex holds one.
4. **It is a view of the Route tab,** at `/d/<slug>/route/briefing`, not a fourth tab and not a
   page of its own.
5. **Trap sentences are open** on this page, where the Overview folds them: the page is for reading
   everything before a key.
6. **The panel's link button follows the view.** One button, whose label and address name the
   briefing when the briefing is in front.

## Design

### What the reader sees

The header is the route tab's. The briefing takes the place of the map; the left column is not
drawn, since there is nothing to draw on; the route panel stays as it is.

At the top: the route's name, the Overview's line saying which key level the damage is given at,
and a link back to the map.

Then one block per pull, in route order. Its heading carries the pull's number on its colour, its
forces, the cumulative percentage and its health, the three numbers the panel's row already shows
(`routeStats`, `pullHealth`). Under it, a `MobTable` of the pull's mobs.

- **Every mob of the pull is listed.** The Overview drops a `low` or unrated mob and a mob with no
  `prio: 1` spell; here such a mob has a row with its count, name and threat, and no chip. The
  Overview is a shortlist, a pull is a census.
- **Order inside a pull:** bosses first, then by threat, then by name in the reader's language, the
  Overview's order, then by MDT's index.
- **An empty pull** shows its heading and the panel's "empty" word. **A route whose pulls hold no
  mob** shows one sentence and the link to the map. A route always has a pull: the document gives
  an empty one to a route that holds none (`src/lib/mdt/useRouteDoc.ts:450`).

The page reads the route that is open, so it follows the reader's edits and a session's as they
happen.

### Getting there

- The pull list's heading in the route panel gains a link, `Briefing`, beside *Select several*. On
  the briefing it reads `Map`. Both are links: a view is an address.
- Clicking a pull's row in the panel scrolls the briefing to that pull's block. The row's click
  already makes it the current pull; the briefing scrolls when another pull becomes current. It
  follows the pull and not its index: arriving on the page scrolls nothing, and neither does a
  peer's edit that moves the current pull down the list.
- Below the docking width, the switch bar offers `Briefing` and `Route`, where the map view offers
  the tools, the map and the route. Following the panel's link, or accepting the import a briefing
  link offers, brings the briefing to the front: the panel that holds the link would otherwise
  stay over the page the reader asked for.
- The drawing tool is dropped on the briefing, as it is on the codex tab. With it goes the selected
  object, which Delete would otherwise remove from a map nobody is looking at.

### The link

`briefingLink(slug, mdt)` sits beside `routeLink` and differs by its path alone:
`…#/d/<slug>/route/briefing?route=<string>`. On the briefing, the panel's button reads "Copy a link
to this briefing" and copies that; on the map it is unchanged. The uid a route gets at its first
copy, the over-length warning and the message channel are the button's own and are shared.

Opening the link lands on a route address, so `pendingRoute` reaches the panel with no redirect and
the import is offered as today.

- **Accepted:** `routeLoaded` drops the parameter and keeps the view, where it now always
  navigates to `/d/<slug>/route`.
- **Declined:** the reader sees the briefing of the route they have open, or the no-pull sentence.
- **In a session:** an import replaces the room's route for everyone, as it does today.

A route link and a session link still lead to the map. The MDT string is the one a route link
carries: nothing of the cards enters it.

### The derivation

`src/lib/routeBriefing.ts`, pure, no React.

```ts
/** Distinct mobs of a pull with their unit count, heaviest in forces first, as the panel lists them. */
pullMobs(pull: Pull, lookup: DungeonLookup): { enemy: Enemy; n: number }[]

interface BriefingMob extends HighlightMob { n: number; mdtIdx: number }
interface PullBriefing { index: number; color: string; mobs: BriefingMob[] }

routeBriefing(route: Route, slug: string, lookup: DungeonLookup, locale: Locale): PullBriefing[]
```

Two extractions keep one implementation of each thing:

- **`pullMobs`** is the grouping `RoutePanel.tsx:285` holds today. The panel calls it.
- **`highlightMob(slug, enemy, locale): HighlightMob`** in `highlights.ts` is the object
  `getHighlights` builds twice. `getHighlights` and `routeBriefing` both call it. The shortlist
  rule stays in `getHighlights`.

Forces, percentage and health stay where the panel computes them: the component reads
`routeStats` and `pullHealth`, which needs the key level from context.

A row is an MDT enemy entry, as in the panel's list, so an npc id MDT lists twice gives two rows
in a pull that holds both. Rank comes from `getIndicators`, never from `enemy.isBoss`.

### The components

- **`RouteBriefing`** (`src/components/route/RouteBriefing.tsx`): the top lines and the pull
  blocks. Takes `slug`, `lookup`, `route` and the current pull.
- **`MobTable`** gains three optional things, none of which the Overview passes, so the Overview
  is unchanged: a count before the name, the `BOSS` mark beside the miniboss one, and
  `trapsOpen`. Rows are keyed by `mdtIdx` when a mob carries one.
- **`DungeonPage`** takes the view, `'map' | 'briefing'`, with the mode; `App.tsx` gains
  `/d/:slug/route/briefing`. `DungeonView` draws `RouteBriefing` where the map is and leaves the
  left column out.
- **`RoutePanel`** takes the view for the heading's link and the link button.
- **`docking.ts`**: `switchViews` and `inFront` are told the briefing has no left column;
  `ViewSwitch` names the middle view `Briefing`.
- **Strings** in `en.ts` and `fr.ts`.

### Not changed

- The codec, the route document, the relay, the cards.
- A pull's own briefing in the panel. It stays the short form a 400-pixel column can hold.
- The Overview page.

## Testing

- **Unit (`routeBriefing.test.ts`).** On a real export and the real dungeon data: pulls in route
  order; unit counts; a `low` mob and an unrated one both present; the order inside a pull; a mob
  with no card; a clone the data does not know; an empty pull; French names and their order. Every
  committed mob has a card, so the mob with none is an enemy of the real type added to a copy of
  the real dungeon, as `MobCard.test.tsx` does.
- **Unit (`highlights.test.ts`, `docking.test.tsx`).** `getHighlights` gives what it gave;
  the briefing view has no tools view to offer or bring forward.
- **Component.**
  - `MobTable.test.tsx`: the count, the `BOSS` mark, traps open; with none of them passed, the
    Overview's rendering as it is.
  - `RouteBriefing.test.tsx`: a block per pull with its numbers; the trap's damage at the route's
    key level; the empty pull; the route with no pull.
  - `RoutePanel.test.tsx`: the heading's link and its two names; the link button's label and
    address in each view; the grouping after its extraction.
  - `DungeonPage.test.tsx`: the briefing address draws the briefing and no map; an accepted import
    stays on the briefing; choosing a pull scrolls to its block.
- **End-to-end (`e2e/briefing.spec.ts`).** Import a real export, open the briefing, read its
  pulls; copy the link, open it in a second browser, accept, and find the same pulls on the
  briefing. In a session, a guest on the briefing sees a pull the host adds.
- **In game.** Nothing: the MDT string is unchanged.

The README's *Routes* section says what the reader can now do.
