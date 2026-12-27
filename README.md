# Keystone Codex

Codex and interactive map for World of Warcraft Mythic+ dungeons, led by the current season —
**Midnight season 2** — with **season 3** published early as a preview. A menu picks which season
the page shows; a past season, once there is one, stays in it, kept frozen. Every dungeon has
three fixed tabs, each its own address: **Overview**, the briefing — the mobs worth knowing, the
traps, and the bosses in encounter order, drawn straight from the codex cards; **Codex**, the
real MDT layout with its packs clickable and a card per mob; and **Route**, an editor that
imports and exports MDT strings — with other people if you want.

Nothing in the code is tied to an expansion: changing season only takes appending it to
`SEASONS` in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then re-running
`npm run data`. The season it replaces stays in the app, archived, and the next one can go up
before its release as a preview — see [Seasons](#seasons).

## Getting started

```bash
npm install
npm run dev
```

## Editing the codex

**Everything that gets written lives in `content/`, one markdown file per mob.** The rest
(names, forces, applicable CC, spells, positions) is extracted from MDT and is not edited by
hand.

```markdown
---
npcId: 270306
threat: high              # low | medium | high | lethal
role: melee               # caster | melee | patrol | add
rank: miniboss            # optional: boss | miniboss — overrides what MDT says
spells:
  - id: 1306911
    tag: tank             # kick | frontal | dodge | dispel | tank | soak | ignore
    prio: 1
    note: "581k physical on the current target."
trap: "Immune to every CC: you have to burst it."
tips:
  - text: "Pull it into the corridor — the frontal has nowhere to reach the healer."
---

Free-form prose: positioning, focus order, cooldowns.
```

`threat` and `tag` drive the rendering (colors, spell ordering by kick priority). A spell
without a `note` falls back to its Wowhead description, and a mob without a file is still
displayed with its MDT data alone — the codex fills in gradually without ever breaking the
app.

The dev server reloads the page: saving a `.md` updates the card immediately.

**Writing your first card?** [CONTRIBUTING.md](CONTRIBUTING.md) walks through it — in the
browser or locally, with a recipe per task ([en français](CONTRIBUTING.fr.md)).

A reader of the site does not have to go that far: every card shown in full ends with a link to
an issue form, filled with its dungeon and its mob, where a tip or a correction is one sentence.
A card nobody has written says so, and links to the guide as well.

`content/<dungeon>/_dungeon.md` carries the timer, the summary, the route plan, and — where
MDT's own encounter order is not usable — a `bosses:` list of npc ids giving the boss cards
their reading order (King's Rest needs one: its Council of Tribes was re-added with new ids,
so MDT's index alone would put King Dazar in the wrong place). A section of the plan still
holding only the scaffold's help comment stays off the page, heading and all, until someone
writes under it.

## Seasons

The home page and the tips page show one season at a time. Once the codex carries more than one,
a menu in place of the season's name picks which, and the address keeps the pick —
`#/?season=midnight-3`, `#/tips?season=midnight-3` — so a shared link shows the same season. The
current season never carries the parameter, so every link written before the menu existed still
leads where it did.

A season is one of three things:

- **current** — the season players run, read from the installed MDT. There is exactly one.
- **preview** — the next season, published before it goes live and read from MDT's development
  branch. There is at most one. Its pages say so: mobs, positions and routes may change before
  release, and a route built on it targets MDT's development version. A dungeon MDT lists before
  populating it shows "Data coming", and one whose map MDT has not shipped shows "Map coming".
- **archived** — a past season, frozen at the MDT release it was last extracted from, and never
  re-extracted.

While a preview is published, the footer cites both MDT versions the codex is read from — the
release's and the development branch's — each beside its season.

### Publishing a preview

A preview is read from a checkout of MDT's development branch for the next patch — `ptr-12.2` for
Midnight Season 3 — and never from the installed addon:

```bash
git clone --branch ptr-12.2 https://github.com/Nnoggie/MythicDungeonTools.git "D:\src\MythicDungeonTools"
```

Declare the season in `scripts/config.mjs` — append it to `SEASONS`, then set `PREVIEW_SEASON` to
its id — and point `MDT_PREVIEW_PATH` at the checkout's root, the folder holding
`MythicDungeonTools.toc`:

```bash
MDT_PREVIEW_PATH="D:\src\MythicDungeonTools" npm run data
```

Without `MDT_PREVIEW_PATH`, `npm run data` rebuilds the preview from its committed files and says
so. At release, point `CURRENT_SEASON` at the preview, set `PREVIEW_SEASON` back to `null`, update
the installed MDT and run `npm run data`: the season is re-extracted from the release, and the one
it replaces is archived.

### Refreshing a preview

MDT's development branch moves while the PTR is open. To follow it, update the clone
(`git -C "D:\src\MythicDungeonTools" pull`), commit any change under `src/data/generated/` first,
then run the chain and the report:

```bash
MDT_PREVIEW_PATH="D:\src\MythicDungeonTools" npm run data
npm run mdt:report
```

Commit the generated files, the maps, any new stubs and the report together, then deploy. The
`mdt-update` skill holds the checks for each step.

## Regenerating data after an MDT update

```bash
npm run data
```

Chains the five scripts, which read the WoW installation and write versioned files —
**the app never reads `D:\jeux` at runtime**, which is what makes it shareable.

| Script | Role |
| --- | --- |
| `npm run extract` | `Midnight/*.lua` → `src/data/generated/*.json` (mobs, clones, packs, forces) |
| `npm run build:maps` | 150 PNG tiles → one 1920×1280 WebP image per dungeon |
| `npm run fetch:assets` | spell IDs → names, icons, descriptions (Wowhead); mob portraits |
| `npm run fetch:text-icons` | the spells of MDT's text picker and the classes and specializations → icons and names, per language (Wowhead) |
| `npm run scaffold` | creates the missing `.md` cards — **never overwrites an existing file** |

If WoW is installed elsewhere: `MDT_PATH="D:\other\path\MythicDungeonTools" npm run extract`.
To change season, append the new season to `SEASONS` in `scripts/config.mjs` and point
`CURRENT_SEASON` at it — everything else (MDT index, force totals, mapID) is read from the game
files. Only the current season and the preview are read from MDT — the current season from the
installed addon, the preview from `MDT_PREVIEW_PATH` (see [Publishing a preview](#publishing-a-preview)).
An archived season is rebuilt from its committed `src/data/generated/<slug>.json`, never
re-extracted.

## Reading the briefing

Opening a dungeon (`/d/<slug>`) shows its **Overview** rather than the codex: a row per mob
worth knowing with its threat and its prio-1 spells, the traps to remember, the tips written
about the dungeon's mobs, and a card per boss in encounter order with its own spells and,
where the card holds one, its trap sentence. A mob's or boss's name links straight into its
full card in the codex, at `/d/<slug>/codex/mob/<npcId>`.

The mob table is a shortlist, not a census: a row goes to a mob with a `prio: 1` spell that is
also rated `medium` or above — or is a miniboss, marked `MINIBOSS` on its row. An unrated mob
does not appear, which is the price of the shortlist: writing its `threat` is what brings it
back. Tips are the exception and are listed for every mob that carries one, rated or not.

Above the table, *Put forward* holds a button for each tag the page's spells carry — `IGNORE` aside,
since a spell to ignore is nobody's — and for any tag you pressed on another page. Press `DISPEL` and every
spell that is not a dispel dims, in the table and on the boss cards; press it again and the page
reads as before. Nothing is removed: a dimmed spell keeps its place and its link. Several tags can be
pressed at once. A spell counts as a dispel whenever it names a dispel type, whatever tag its card
wrote. The browser remembers the pick, for every dungeon and for a route's briefing; it is yours
alone, and no link, route or session carries it.

The **Overview / Codex / Route** tabs in the header are fixed and always present, each its own
address (`/d/<slug>`, `/d/<slug>/codex`, `/d/<slug>/route`); the URL follows whichever you
pick, so a link to any of the three can be shared directly.

## Reading the map

Every unit is a circular portrait, like in MDT. The information reads on four levels:

- **The ring** gives the threat level (`threat` in the card): red for lethal, orange for
  dangerous, gold for watch-out, green for harmless, amber for a boss, grey when it has not
  been assessed yet.
- **The size** gives the rank: a boss blip is biggest, a miniboss sits between, everything else
  is trash-sized. Rank comes from `rank` in the card, falling back to what MDT flagged.
- **The pips** above the portrait flag `K` a spell to interrupt, `T` a tank buster, `D` a
  dispellable spell, and `?` something written about this mob — or about this pull.
- **The outlines** surround packs in Codex mode, and pulls (with their number) in Route mode.

`K` and `D` are **derived from MDT** — 75 interruptible spells and 108 dispel types are
already filled in without you writing anything. `T` and the threat level come from the
cards: their absence means "not assessed yet", not "harmless". The *Legend* button on the
map is a reminder of all this.

A `?` sits on the mob when the tip is about the mob, and **on the pack** when the tip names
the pull it is about (`packs:` in the card) — the advice is about taking that group, and the
card it happens to be written on is only where the sentence lives.

Hovering a mob in the codex highlights it on the map and dims the others; clicking a unit on
the map opens its pack and scrolls the panel to its card.

On a screen narrower than 1024 px, the codex and the route panel fold into a drawer over the map,
and a bar above the map says which is in front; the route page's left column folds the same way
under 1280 px. On a phone a drawer covers the whole map, and the side panel, not the map, is what opens first,
again whenever you switch between the Codex and Route tabs. A route's briefing has no left column: the bar
offers the briefing and the route there, and *Briefing* or *Map* brings forward what it leads to. Clicking a
mob on the map brings the
codex back at its entry, and a link to a pull brings the map. On the route page, placing a note or
long-pressing a mob brings "Mob & tools" forward; near a pull's number, where a held finger picks up
the number, it does so once the finger lifts without having moved. The map's *Legend* opens by itself
only in a window at least 640 px wide and 500 px tall, so on a phone, upright or sideways, it waits for
its button. It stops above the map's buttons and scrolls when the map is too short for it. *Legend* closes
it again, and so does its own × where it waited for its button or has to scroll.

The wheel, the **−** and **+** buttons and, on a touch screen, two fingers zoom the map, out to the whole of
it at least. Two fingers also carry it, with a drawing tool too, where one finger draws. Under *Select*, a
finger that landed on a drawing, a text or a note drags that instead.

## Routes

A dungeon's **Route** tab lets you:

- keep **several routes** for each dungeon, as MDT does: the button beside the route's name lists
  them, opens one, starts a new one, duplicates the one open or deletes it, after asking;
- paste an MDT string to import it as a new route (current `!~MDT2~` and legacy `!` formats); a
  link carrying a route adds it the same way, beside yours. A string MDT exported with several
  routes (its *Multiple Routes* export), another dungeon's route, or a route you already have opens
  a list first: tick the routes to import, each joins its own dungeon's list, and *Replace* swaps
  one you already have for the incoming one;
- click a pack on the map to add it to the current pull (Ctrl+click targets a single mob,
  clicking again removes it);
- reorder and color the pulls, following the cumulative forces;
- open a pull's menu, from its `⋯` button or a right-click on its row, to insert an empty pull
  before or after it, merge it into the pull above or below, or clear it, as MDT's pull menu does.
  A merged pull keeps the colour of the pull it merged into;
- drag a pull's number on the map onto another pull, its number or its outline, to merge the two, as in
  MDT. With a finger, hold the number for a moment first: a finger that moves at once pans the map.
  Escape, or a drop anywhere else, puts the number back. A merge cannot be undone;
- select several pulls in the list to merge, clear or delete them at once from that menu:
  Ctrl+click adds or removes one, Shift+click adds a range, and *Select several* does it by plain
  clicks or taps. The last one selected is the current pull, the one the map adds to. In a
  session, each person has a selection of their own, which stays on its pulls when somebody
  else adds, moves or deletes others;
- pick the **key level**, +1 to +35, in the dungeon's header, which the Codex tab shows too
  (+10 until you pick one, or the imported route's own level): every health on the page — a
  mob's on its card and on the map, a pull's total in its row — is the one MDT shows at that
  level. The damage its card and its trap quote follows it too, before armour and defensives; MDT
  shows none, and Wowhead gives a Mythic 0's. A shield or a healing absorb stays as Wowhead gives it,
  and `?` stands for a figure Wowhead does not have. The level belongs to the route, as MDT's
  `difficulty`: a session shares it, and an export carries it. At +7, +8 and +9, where the week decides
  which of **Fortified** and **Tyrannical** is active, pick it beside the level: MDT counts neither
  there, so a health the affix raises is above MDT's. The pick stays in your browser. A dungeon's
  briefing page has no route, and gives its traps' damage at +10;
- unfold a pull's **briefing**: its mobs, what to interrupt there, and their traps. It stays on that
  pull when somebody else in the session edits the list, and closes if they delete it;
- read the route's **briefing**, at `/d/<slug>/route/briefing`: *Briefing*, above the pull list, puts
  it in the map's place, and *Map* brings the map back. Both keep a session's room in the address, so
  reloading the briefing asks to join again, as reloading the map does. It lists the pulls in route order, each with
  its forces, the share of the dungeon reached with it and its health, and under each pull every mob
  it holds, bosses first and then by threat: how many units, its `prio: 1` spells with their tags
  and dispel types, and its trap sentence, open. A `low` or unrated mob has its row too: the
  Overview is a shortlist, a pull is a census. *Put forward*, under the route's name, dims the
  spells outside the tags you press, as on the Overview. Clicking a pull in the list scrolls the briefing to
  it. The page reads the route that is open, so it follows your edits and a session's as they happen.
  There the link button reads *Copy a link to this briefing*: whoever opens that link is offered the
  route, as with a route's link, and stays on the briefing once it is loaded;
- hover a mob on the map to read its entry and its worth in a column beside the map, without
  leaving the tab; right-click a mob to hold that entry in place while you compare another;
- **draw on the map**, and read back what an imported route drew;
- copy an MDT string that reimports in game, for the route open, or with *Copy several…* for
  several of your routes at once, ticked across the dungeons of the page's season: one string,
  written as MDT's *Multiple Routes* export writes it, which MDT imports through its own list.
  Only routes with an enemy in a pull or a drawing are listed, as in MDT. A route gets an identifier
  the first time you copy it, by string or by link, and keeps it, as in MDT: copy it again after a
  change, and whoever imports it is offered to replace the version they have, in MDT and here. In a
  session, everyone copies the room's route under one identifier. A duplicate is another route.

When a route exists, the codex cards carry a pip with the pull number, and hovering a pull
highlights its mobs on the map.

### Drawing on the map

The toolbar over the map carries seven tools — *Select*, *Note*, *Arrow*, *Line*, *Draw*, *Raid marker* and
*Erase* — and draws what MDT itself draws, so everything here survives a round trip through the game.

*Raid marker* puts one of the game's eight markers on a single mob, as MDT's own right-click menu
does. Pick a marker, then tap a mob to set it and tap again to take it off; *None* takes off
whatever is there, and *Clear all markers* takes off every one, which `Ctrl+Z` brings back. A marker is a
planning note: nothing marks the mob in game. Markers show for everyone in a session as they are
set, and a route imported from MDT shows the ones it carries.

*Arrow*, *Line* and *Draw* take one of eight colours and three widths; the choice is yours alone and is
not part of the route, so two people in a session each keep their own. *Line* draws straight from where you
press to where you let go. *Note* drops a pin carrying text. *Select* edits what is already there, and a drag
moves a stroke, an arrow, a line or a pin; a session sees the move once you let go. *Erase* removes one
object, and *Delete all drawings* removes every stroke and note at once, everyone's in a session.
A stroke partly rubbed out with MDT's eraser keeps its gaps, here and on the way back, and stays one stroke:
whichever piece you take, all of it is selected, moved or erased.
`Ctrl+Z` / `Ctrl+Shift+Z` undo and redo, a deletion of every drawing included. `Escape` drops both the
selection and the tool. Undo takes back markers and drawings only: what happens to a pull — the pull menu's
entries, *Clear pull* included, like deleting and moving a pull — is not undone.

A text made with MDT's *Text* tool shows as it does in game: its colour, size, alignment, background and
rotation, with the parts coloured by `|cffRRGGBB…|r`. *Select* moves it and rewrites its words, colour codes
included. It keeps its style on the way back to MDT, where the style is set. A text left empty is deleted, as
in MDT. The icon tags of MDT's text — a raid marker, a role, a class, a specialization, a spell of MDT's
picker or of the open dungeon, such as `{skull}`, `{tank}`, `{Mage}`, `{spec:62}` or `{spell:2825}` — show as
their icon in the line, at the size of the text. Any other tag stays as it is written.

Every route is saved to `localStorage`, each under its own key, encoded as an MDT string — that
format already carries everything, drawings and notes included, so what an imported route drew
comes back out on re-export whether you touched it or not. A route saved before the list existed
is the first route of the list.

### Editing together

The route is held by a [Y.js](https://docs.yjs.dev/) document **at all times**, even outside
a session: there is therefore only one code path, and opening a session merely attaches a
network provider to it. Changes go through intent operations ("add this pack to pull 3")
rather than a wholesale replacement, which lets two people edit different pulls without
overwriting each other.

The "Edit together" box asks for your name first — it stays empty until you type one, and
*Open a session* / *Join* stay disabled until it is filled in. Once set, it is remembered for
next time, but you can still change it mid-session; everyone else sees the update without a
reconnect. The name travels as typed, in whichever language you wrote it.

*Open a session* generates a six-character code, shown next to a link
(`…#/d/<dungeon>/route?room=<code>`) that carries the same room — read the code out on Discord, or
send the link itself. The code field under *Join* only takes the code: it is six characters
wide and pasting a whole link there just truncates. A link is meant to be opened directly, and
opening it by itself connects nothing: it loads the dungeon on the Route tab and shows a card
asking whether to join, so nobody is pulled into a session by clicking a link someone else
posted; reloading that link asks again rather than reconnecting on its own.

Joining leaves your own routes as they are: the room's route is saved nowhere on your side, and
leaving opens again the route you had open — or the next time you open the dungeon, if you closed
the tab first. *Keep a copy* adds the room's route to your routes. A host's document *is* the room:
everyone's edits are saved to the host's route, there and after everyone else leaves. While a
session is open the route list stays as it is, and an import replaces the shared route, for
everyone; a string carrying several routes is refused there.

Every participant's cursor is drawn on the map, as an arrow and a name pill; yours is not
drawn a second time. Positions are shared in the map's own coordinates, so two people zoomed
in differently still point at the same mob.

Sessions meet on a relay the project runs — nothing needs configuring. If you're running your
own relay, point at it in `.env.local` (already ignored by git):

```bash
VITE_COLLAB_URL=ws://127.0.0.1:8787
```

and start it with:

```bash
npx wrangler dev --config relay/wrangler.toml
```

While a join is waiting on the relay, the panel says so alongside the empty pull it seeds in
the meantime, rather than leaving that empty route to speak for itself; if five seconds pass
with no answer, a notice appears on the map saying the relay is not answering and that your
local route is safe, with a button to leave. It clears itself if the sync lands late.

A session that goes quiet pauses itself — the tab hidden for five minutes, or visible but
untouched for fifteen — and disconnects rather than sitting there unattended. Nothing is lost
when it does: the route, the room and your own routes are exactly as you left them.
A *Return to the room* button in the route panel picks the connection back up.

## Tests

| Command | Role |
| --- | --- |
| `npm test` | Unit and integration tests (Vitest) — fast, no browser, nothing to start first |
| `npm run test:e2e` | The same app and relay, exercised in a real Chromium browser (Playwright) |

```bash
npm test
```

The CBOR codec is validated against the RFC 8949 appendix A vectors, and against a route
actually exported from the game: the re-encoded CBOR is byte-for-byte identical to what MDT
produced. See `src/lib/mdt/__fixtures__/README.md` to renew that fixture if a patch changes
the format.

Three quirks of the game's serializer, discovered through this fixture and documented in the
code: strings go out as CBOR major 2 (Lua only has byte strings), the compression is **raw**
deflate, and an empty table becomes an empty array (`0x80`).

```bash
npx playwright install chromium   # once, before the first run — add --with-deps on Linux, as CI does
npm run test:e2e
```

Starts a local relay and serves the real production build itself, so nothing else needs to be
running first, and drives a real two-browser join through a session — the same "Edit together"
flow described above. Ports 4173 and 8787 need to be free: reusing a server already listening on
either is deliberately disabled, so a leftover process there fails the run rather than being
silently reused.

## Continuous integration and deployment

Four separate workflows:

| Workflow | Trigger | Role |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) | pull requests, push to `main` | types, tests, build (end-to-end runs independently) |
| [Deploy](.github/workflows/deploy.yml) | **manual**, by a maintainer | end-to-end, types, tests, build, tag, publish to Pages |
| [Relay](.github/workflows/relay.yml) | **manual**, by a maintainer | tests, publish to Cloudflare Workers |
| [End-to-end](.github/workflows/e2e.yml) | called by CI and by Deploy, or dispatched by hand | the Chromium suite against a real build and a local relay |

`e2e.yml` is the one definition both CI and Deploy call (`workflow_call`), so there is a single
place that says what an end-to-end run is; manual dispatch stays available for checking it on its
own.

Going live is a deliberate gesture: nothing ships automatically. From the *Actions* tab →
*Deploy* → *Run workflow*, you pick the branch or tag to publish.

The deployment replays the types and the tests rather than relying on CI, and before the build
step can even start, the same Chromium suite CI runs has to pass — a failure there stops the
build from starting rather than being caught afterward. Being manual, it can target any ref —
including a commit CI has never seen — so it cannot inherit any guarantee. What used to be a
minute of checking is now a browser run first and that minute after, in exchange for not being
able to publish a broken build.

The deployment also tells the build the address the site is published at, which it asks GitHub
Pages for: a link pasted in a chat shows a preview image only when that image has an absolute
address. No file gives the build that address: it reads it from `SITE_URL`, which the deploy
workflow takes from GitHub Pages, so a fork that deploys gets its own preview address without
editing the build. A build that is not told — `npm run build` on your machine, or CI — carries
the description and the title, and no preview image.

Every publication lays down a `vYYYY.MM.DD-<run number>` tag, so you can tell at a glance
which commit is online. The name can be overridden at launch, and tagging can be turned off.
Laying the tag is idempotent: an already-present tag does not interrupt the deployment.

**To do once**, in the repository settings: *Settings → Pages → Source* → **GitHub Actions**.
Without it, the workflow fails: before the build when Pages is not enabled at all, at the
deployment step otherwise.

The workflow runs **no** extraction script: they need a WoW installation, which does not
exist on the runner. Since the data and the assets are versioned, the build stands on its
own. After an `npm run data` locally, the result must therefore be committed for the live
site to update.

For a manual build:

```bash
npm run build
```

Produces a static `dist/` of about 6 MB. Asset paths are relative and routing is hash-based,
so the site works just as well at the root of a domain as in a subpath like
`/keystone-codex/`, with no server-side URL rewriting.

## Licence and sources

keystone-codex is under the **GNU General Public License, version 2** — see
[LICENSE](LICENSE). That is MDT's licence, and this project redistributes MDT material:
mob data, clones, packs and forces are extracted from its dungeon files, and one of them is
committed verbatim as a test fixture.

Mob data, maps and positions come from
[Mythic Dungeon Tools](https://github.com/Nnoggie/MythicDungeonTools). Spell names, icons and
descriptions come via Wowhead.

Maps, icons, portraits and spell text are World of Warcraft material and belong to Blizzard
Entertainment; no licence granted here applies to them. This project is neither affiliated
with nor endorsed by Blizzard Entertainment. [NOTICE.md](NOTICE.md) says which file comes
from where.

**The running site says the same thing**, rather than leaving it to whoever clones the
repository: the home page and every dungeon's Overview carry a credit line with the licence,
the source and the two upstreams, and the map's *Legend* carries the short form. The MDT
release named there is read from `src/data/generated/mdt.json`, so it cannot be stale by hand
— a reader can tell at a glance whether the map in front of them is a patch behind.
