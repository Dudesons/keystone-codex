---
name: testing
description: How keystone-codex is tested — what each suite covers, testing what needs a WoW install or the network, the end-to-end suite, and the known intermittents that are not yours to chase. Read before writing, running or debugging a test.
---

# Testing keystone-codex

The rules — TDD, no mocks, pristine output, no test type skipped — live in `AGENTS.md`. This is
the detail behind them: what exists, how to test what CI cannot reach, and what is already known
to misbehave.

## Where the repository actually stands

The no-exceptions rule in `AGENTS.md` is closer to today's reality than it was: unit, integration and relay coverage
existed already, and end-to-end now does too. What exists:

All green, run as two Vitest projects (`npm test` runs both, and its own output is the current
count — quoted arithmetic here would only go stale): `app`, node and jsdom, and `relay`, in
workerd via `@cloudflare/vitest-pool-workers` — which needs neither network nor a Cloudflare
account. No mocks anywhere: the tests read the real generated data and the real `content/*.md`
through the codexData plugin's modules, loaded as a page loads them, and real committed artefacts
for anything that would otherwise need the network or a WoW install.

Separately, `npm run test:e2e` runs the scenarios in the table below in a real Chromium browser
through Playwright, plus one smoke test that only proves the harness itself loads the build.
`npm test` deliberately does not run them — a checkout with no browser installed still gets a
clean, fast `npm test`; `npm run test:e2e` is the separate door for the slower suite that needs
Chromium. Playwright starts both servers itself: a local `wrangler dev` running the real relay,
and `vite preview --base=/keystone-codex/` serving the real production build under
`/keystone-codex/`, the same sub-path the site is deployed at — so the suite needs neither the
network nor a Cloudflare account, and a share link that dropped that sub-path would fail here
exactly as it would in production.

| Type | Runner | Actual coverage |
| --- | --- | --- |
| Unit | Vitest, `app` project (node) | **All of `src/lib/`** — `mdt/codec`, `mdt/textRuns`, `mdt/iconTags`, `mdt/route`, `mdt/useRouteDoc`, `mdt/routeStore`, `mdt/routeBatch`, `geometry`, `npcs`, `indicators`, `content`, `content.integrity`, `written`, `codex`, `homeCards`, `cardFile`, `contribution`, `health`, `damage`, `keyRules`, `pullSelection`, `data`, `highlights`, `routeBriefing`, `routeAddress`, `pageTitle`, `repository` (against the real `.github/ISSUE_TEMPLATE/tip.yml` and the real contributor guides), `tagFilter`, `tips`, `tipIndex`, `seasons`, `collab/presence`, `docking`, `media`, `maps`, `i18n/detect`, `i18n/format`, `textIcons` — plus `map/viewport`, `map/pullDrag`, `src/build/bundles`, `src/build/codexData`, `src/build/mapCards`, `src/build/siteHead`, `scripts/tile-layout`, `scripts/map-cache`, `scripts/lua-table`, `scripts/mdt-dungeon`, `scripts/season-index`, `scripts/wowhead-tooltip`, `scripts/wowhead-fetch`, `scripts/text-icons`, `scripts/content-stub`, `scripts/git-rev` and `scripts/fixture-patch`, and `scripts/generated-index.test.mjs`, which checks the committed `dungeons.json` and `seasons.json` against what the season list and the dungeon files rebuild |
| Integration | Vitest, `app` project (jsdom) | Every component — the codex chain (`Badges`, `MobCard`, `CodexPanel`, `MobTips`) — a full card ending with its link to the tip form, read on a written card, on the unwritten stub of `content/__fixtures__/`, on a mob with no file and in French, and a compact card carrying none —, the highlights chain (`MobTable`, `TrapList`, `BossStrip`, `TipList`, `TipCard`), `RoutePanel`, `RouteBriefing`, `TagFilter`, `RouteImportDialog`, `RouteExportDialog`, `ImportReport`, `DialogFrame`, `PullMenu`, `RouteSwitcher`, `DungeonMap`, `SeasonBanner`, `ViewSwitch`, `DungeonGrid`, `KeyLevelField`, `useWeeklyAffix` (`src/lib/keyLevel.tsx`), `useTagPick` (`src/lib/tagPick.tsx`), `MapImage`, `LoadBoundary`, `CrashBoundary` and `NoMobsYet` — whose "coming" states run on a real dungeon with its enemies emptied, on a slug with no committed map, or on a map image that fires `error` —, the home page, `TipsIndex`, which lists the season's tips by dungeon, and `DungeonPage`, which mounts the map and both side panels together, and is also laid out at phone, 1024 px and 1280 px widths, and gives the tab a title naming the dungeon, its view and the mob whose card is open (the titles of the pages that mount no map are in `App.test.tsx`) — against the real dungeon pool. The home page and `TipsIndex` are also tested with the real season given another status (`withSeasonAs()` in `src/test/seasons.ts`) |
| Relay | Vitest, `relay` project (workerd) | The Cloudflare Worker in `relay/`: room lifecycle and the origin allowlist, run inside the same runtime a deploy actually uses |
| End-to-end | Playwright, Chromium (`npm run test:e2e`) | Scenarios in a real browser: a real browser socket, carrying a real `Origin`, is accepted by the real relay and presence comes back (the deployed host's entry in `relay/src/index.js`'s `ALLOWED_ORIGINS` cannot be exercised from this local harness, and stays verified by eye); a join link carrying the deployed sub-path into a second browser, whose invitation is asserted **in the viewport** rather than merely visible — only a real browser can tell those apart, and the invitation used to be reachable only by scrolling; two viewports agreeing on where a shared cursor points; a local route untouched by a session joined, and opened again on leaving; an eraser drag that survives the map's own pointer capture and retargeting; a stroke that reaches a second browser while it is still being drawn; a video tip's embed loading only once the reader clicks, with no request to YouTube before that click, and its link out surviving the deployed sub-path; the map marking the pull a scoped tip is about with a `?` on the pack itself — one mark, rather than a badge on each of the eleven clones of the mob the tip happens to be written on; the briefing page's own tip card loading no embed and contacting no YouTube host until its button is clicked, after which the iframe names the right video; a video folded away again dropping its embed and reopening on a third click; the briefing listing the three bosses Den of Nalorakk really has rather than the four MDT flags, with the demoted one marked in place on its own row; a tip's pull chip on the season index jumping the map to the pull it names, asserted by the blip growing well past double its unfocused size and its centre landing inside the map's visible area, since jsdom lays everything out at zero and leaves that arithmetic unobservable there; picking the preview from the home page's menu writing `?season=` into the address, with the preview's note and its eight dungeons; a preview dungeon carrying the banner with its development version and a way back to its season, and a preview dungeon MDT has not populated saying so (skipped once MDT has mobs for every preview dungeon, the jsdom tests keeping that sentence covered) — the six loading scenarios of `e2e/loading.spec.ts`: the home page fetches no dungeon and hovering a card starts its dungeon; a French reader fetches the base and the French bundle; switching a dungeon page to French fetches the French bundle only after the click and shows French card text; a dungeon chunk gone after a deploy offers Reload, and so does the dungeon page's own code, behind `lazy()`; a search index gone offers Reload inside the palette, with the page behind it still on screen; the codex panel of a dungeon whose plan is still the scaffold's template showing no heading with nothing under it, in English and in French; the briefing, codex and route pages at 375 × 812 with touch, 768 × 1024, 1024 × 768 and 1280 × 720 (`e2e/layout.spec.ts`) — the title wider than zero, no content wider than the window (a phone widens `innerWidth` to fit it), the map at its width beside or under the panels, and the map's legend open on arrival at every size but the phone's; a phone, upright or held sideways at 812 × 375, bringing the map in front with no legend over it, and the *Legend* button still opening it; on a phone whose own bars leave it 375 × 667, and on one held sideways, the open legend ending above the map's buttons, scrolling to its last line under a finger that leaves the map where it is, and closing with its own button and with *Legend*; its own button taking the tap over a note that lies beneath it; on a laptop, the legend letting the pointer through until the window is too low for all of it; a mob tapped on the map on a phone bringing the codex back; a join link followed on a phone while the map is in front showing the invitation with its name field focused; and the invitation in the viewport on a phone too; a French reader meeting Den of Nalorakk by its French name on its home card, in its header — with the English name laid out visibly beside it — and on a search row, from the French index the build wrote, and an English reader's header carrying one name; the home page drawing every card from its card-sized image and fetching no full map, that image at least as wide as a card at its widest — one column, in a window just under 640 px —, and a preview dungeon without a map saying so on its card and on its page with no request for any image of it (skipped once every preview dungeon has its map, `MapImage.test.tsx` keeping that case covered); a route imported from a real MDT export showing its raid markers on the right mobs, and a marker set in one browser reaching a second one in the same session and leaving in the copied MDT string, which a third browser imports with the marker in place; an import winning over the first marker another browser set at the same moment, the two made concurrent by holding back what each page sends the real relay (`gateRelay` in `e2e/fixtures.ts`); a key level chosen in one browser arriving through a route link and through a session, and a card's health following it; an ability's damage following it on the card, and given at +10 on the briefing page, which has no route; the week's affix picked beside the level at +8, a mob's health and damage following it, and the pick still there after the overview tab; a pull merged from its row's menu, an empty pull inserted from a right-click and a pull cleared in one browser reaching a second in the same session, and a third browser importing the copied MDT string with the same pulls; a guest adding a pack before the room's route reaches it, its messages held back by `gateRelay`, both browsers keeping its pack and the host's, and the host finding both after a reload; several pulls selected with Ctrl+click and Shift+click, merged for a second browser in the same session and for a third that imports the copied string; pulls selected by touch on a phone through *Select several*, cleared then deleted from a menu that stays inside the screen; a tap on a phone's map feeding the pull selected there, once a pull added above it in another browser has pushed it down; a pull's number dragged with the mouse onto another pull's, which merges the two in the list and in the copied MDT string, after a plain click on a number has reached the mob beneath; on a phone, a number held then dragged that merges them too, where one held and lifted in place opens the card of the mob beneath, with no click landing on the panel it comes in, and one swiped at once pans the map; and, on a portrait tablet, one dropped on the panel over the map merging nothing; on a phone (`e2e/pinch.spec.ts`), two fingers moved apart zooming the map and carrying it with what was between them, the one left down panning it, two brought together stopping at the whole map as *Zoom out* does, none of it opening a mob's card, and two fingers zooming under the *Draw* tool and drawing nothing, the stroke the first had begun included, where one finger then draws; a row dragged by a real pointer while a peer adds a pull above it or deletes some, moving the pull picked up, or nothing once that pull is gone, and leaving no row marked — only a real browser ends a drag on the element it started from, whether or not that element is still in the page; an open briefing staying on its pull as a peer adds one above it, and closing when the peer deletes it; the route a dungeon had before the route list, stored as the previous build stored it, found as the list's first route; routes created, renamed, duplicated, switched to and deleted, and the list found again after a reload, by mouse and by touch on a phone, inside the phone's width; a guest keeping a copy of the room's route and finding it after leaving; a shared link adding its route beside the reader's own; a line drawn in one browser and dragged there under *Select* by a real pointer, reaching a second in the same session, and a third browser importing the copied MDT string with the line where it was moved; *Delete all drawings* emptying a real MDT export's map in two browsers and in the copied string, and `Ctrl+Z` bringing every drawing back in both; a line one browser deletes while the other drags it, coming back on `Ctrl+Z` where it was dragged, in both; a stroke of a real MDT export dragged and a note of it erased as the first edits made to it, leaving the copied string with every other entry as MDT wrote it; a stroke partly erased in MDT, whose gaps neither paint nor answer the pointer, dragged by its middle piece and leaving in the copied string with the same segments, shifted; a stroke of which a dot is left, dragged by that dot; a line dragged across itself at the zoom the map opens at, by a slow hand and by a fast one, and a note's pin dragged by its edge — the hand leaves the object before the drag is confirmed, and only a real browser holds the pointer there; a real batch exported from MDT, pasted on one dungeon and filling each dungeon's list, matched on a second paste with *Replace*, offered by a link, and imported by touch on a phone; routes of that batch ticked across two dungeons and copied as one string, which a second browser's import list reads as exactly those routes, and the export list fitting a phone and copying by touch; a route copied, changed after a reload and copied again, whose second string replaces the first in another browser's list through *Replace*; a guest's copy giving the room's route the `uid` the host then copies it under, and a guest who adds a pack and copies before the room's route reaches it, its messages held back by `gateRelay`, leaving that route's `uid` as it was; the text objects of a real MDT export lying where MDT puts them, measured on screen at two zooms and, on a copy of that export, aligned right and rotated, in their colours and in the bundled font; one of them dragged, then one rewritten under *Select*, leaving in the copied MDT string with its `tx` flag and its style in place; one emptied gone from the map and from the string until `Ctrl+Z`; and a guest seeing them in their style; the icon tags of a text (`e2e/text-icons.spec.ts`, on a copy of that export whose text is rewritten, and once on `real-export-icons.txt`, whose tags MDT's own picker wrote): a marker, a role, a class, a specialization and a spell each drawn as an icon of the text's size inside the text's box, before and after a zoom, from the site's own images and with nothing asked of another host; the tags leaving in the copied MDT string as written; the table of icons' chunk not fetched for a text with no tag, a marker or a role, and fetched for a class; with that chunk gone, a class staying as written while a marker stays an icon, and no alert shown; and an icon turning with a rotated text; a route's briefing listing the pulls of an imported route in the map's place, its link bringing a second browser to the same briefing through the import offer, that offer accepted by a reader scrolled down a longer route of their own leaving the whole title of the route that came in on screen — the panel's selection has begun a smooth scroll towards the old route's block by then, which only a real browser runs —, and a guest who follows *Briefing* then *Map*, each address keeping the room, staying in the session, being offered the room again after a reload on the briefing, and seeing each pull the host adds; a reader's pick of spell tags dimming the chips outside it at their real opacity, in the mob table and on a boss card, outlasting a reload, following the reader from the Overview to a route's briefing, and staying out of the address and of the link a briefing copies; a page that throws — a dungeon chunk that imports and holds the wrong shape — showing the crash screen in place of a blank page, with the error's words on it and in the console, a way home that works while the chunk is still wrong, and on a route page the sentence about where a route is kept, then the page back after a reload; the page's head as a chat's crawler reads it, with no code run — the description and the Open Graph tags, the preview image answering as a PNG at its absolute address, the tab's icon and the touch icon — and the tab's title following the reader from the home page to a dungeon, a mob's card, a route and its briefing; a mob's card ending with its link to the tip form, read and never followed, whose address names the form, the dungeon and the mob as an English and as a French reader see them — plus one smoke test that only proves the harness loads the build |

**Not covered directly:** `lib/i18n/context.tsx`,
`components/LocaleSwitcher.tsx`, `components/route/useHeldPull.ts`, `components/map/usePullDrag.ts`,
`components/map/usePinch.ts`, `routes/usePullSelection.ts`, `App.tsx` and `main.tsx`.
`context.tsx` and `LocaleSwitcher` are exercised by every component test through `renderEn` /
`renderFr`; `useHeldPull.ts` and `usePullSelection.ts` are exercised
through `DungeonPage`, beside a real peer, `usePullDrag.ts` through `DungeonMap` and
`DungeonPage`, and `usePinch.ts` through `DungeonMap`; `App.tsx` and `main.tsx` are wiring. What remains in the scripts after their
logic moved out is reading and writing — plus `fetchRetry`, `pool` and `downloadTo`, generic
plumbing whose testing would need a local server for less than it proves.

`showAtRev` (`scripts/git-rev.mjs`), which reads a file as it stood at a git revision for
`mdt:report`, is tested against the repository's own `HEAD`, which every checkout has, CI's
shallow one included. Its silent case runs in a child process: without a `stdio` option,
`execFileSync` copies a child's stderr to the caller's, and only a separate process shows what
reached it.

`readCardFacts` (`scripts/card-audit.mjs`) grades cards for `mdt:report` by the codex's own rule,
`isWritten` in `src/lib/written.ts`, imported as TypeScript. Vitest resolves imports that plain
node does not, so one of its tests runs the report's path in a child process. Another reads every
base-language card under `content/` both ways and expects no disagreement.

## Testing what needs a WoW install or the network

**CI runs no extraction script** and has no WoW, so no test may depend on either. When a
script needs something the runner cannot reach, commit a **real artefact** rather than
writing a fake, and split the pure logic out of the script so it can be pointed at that
artefact:

| Fixture | Feeds | Why real |
| --- | --- | --- |
| `src/lib/mdt/__fixtures__/real-export.txt` | the MDT string codec | the only proof the game accepts what we produce |
| `src/lib/mdt/__fixtures__/real-export-markers.txt` | `markers.ts`, the codec | MDT's `enemyAssignments` shapes, the empty table *None* leaves behind, and the only proof our encoder writes markers as MDT does |
| `src/lib/mdt/__fixtures__/real-export-batch.txt` | `routeBatch.ts`, `e2e/batch.spec.ts`, `e2e/batch-export.spec.ts` | MDT's multi-route wrapper, the only proof each route's bytes are the ones MDT wrote, and the only proof the wrapper `encodeRoutes` writes is MDT's |
| `src/lib/mdt/__fixtures__/real-export-text.txt` | `objects.ts`, the codec, `useRouteDoc.ts`, `e2e/text-objects.spec.ts` | MDT's text objects as the game stores them — `tx`, and colour, size, alignment and background in `d[6..9]` — and the only proof an edit made here keeps them |
| `src/lib/mdt/__fixtures__/real-export-icons.txt` | `iconTags.ts`, the codec, `objects.ts`, `useRouteDoc.ts`, `e2e/text-icons.spec.ts`, `e2e/drawing-tools.spec.ts` | the icon tags as MDT's picker writes them, and the only proof the ones we read are the ones the game exports. Also a stroke partly rubbed out with MDT's own eraser: a gap is only a pattern in `l`, and one we wrote would be our guess at what the eraser leaves |
| `scripts/__fixtures__/AltarOfFangs.lua` | `mdt-dungeon.mjs` | a hand-written sample would only contain the cases we already thought of |
| `scripts/__fixtures__/ThraegarsStand.lua` | `mdt-dungeon.mjs` | the one shape a dungeon takes on MDT's development branch before it is populated — an empty file we wrote would be our guess at it |
| `scripts/__fixtures__/PresetTextSpells.lua`, `PresetTextIcons.lua` | `text-icons.mjs` | the two files MDT's text icon tags are read from: the picker's list and the class names are MDT's, and a list we wrote would be our guess at how it is written |
| `scripts/__fixtures__/Locales/*.lua` | `lua-table.mjs`, `mdt-dungeon.mjs` | MDT's own string tables: the locale guard, the escapes and the translations a named map point is shown with are MDT's, not ours to imagine |
| `scripts/__fixtures__/wowhead/*.json` | `wowhead-tooltip.mjs`, `wowhead-fetch.mjs` | `classifyLines` rests on Wowhead ordering its lines identically across languages — HTML we wrote would satisfy that claim by construction |
| `scripts/__fixtures__/wowhead/class-hunter.{en,fr}.html` | `text-icons.mjs` | a class page's own lines in both languages: the French page links *Beast Mastery* a second time with another icon, which only a captured page can show |

A fake would test our own idea of the input, which is exactly the failure mode the Test
Quality rules name. Capturing a real response costs the same effort and tests the real thing.

`scripts/extract-mdt.mjs`, `scripts/build-maps.mjs`, `scripts/fetch-assets.mjs` and
`scripts/fetch-text-icons.mjs` all run `main()` at import, so importing one runs the whole job. Pure
logic has to move to its own module — `mdt-dungeon.mjs`, `tile-layout.mjs`, `text-icons.mjs` — before
it can be tested at all.

`MDT_PATH` resolves from the environment first, then from `MDT_CANDIDATES` in
`scripts/config.mjs`. Add a candidate rather than editing one: no single machine's layout
should be the repository's only truth.

`RoutePanel` owns no route state — it calls `actions`. Its tests pass a recorder in place of
the real actions and assert on the calls. That is not a mock of behaviour under test: the
actions themselves are covered by `useRouteDoc.test.tsx`, and what these tests pin is that a
click reaches the document at all.

Component tests carry the `// @vitest-environment jsdom` pragma at the top of the file — the
default environment stays `node` so the `lib/` suite stays fast. Testing Library runs without
`globals: true`, so every component file must declare its own `afterEach(cleanup)`; without
it, renders pile up in the document and `screen` queries start matching several elements.

jsdom implements neither `Element.prototype.scrollIntoView` nor `ResizeObserver`, and the
codex panel and the map respectively need them. Stub both in the test file that mounts them,
as `CodexPanel.test.tsx` and `DungeonPage.test.tsx` do. They are environment gaps, not
behaviour worth simulating: jsdom lays everything out at zero anyway.

jsdom implements no `matchMedia` either: `DungeonPage` asks it which panels dock beside the map,
and `DungeonMap` whether the window has room for the legend. `installMatchMedia()` and
`layOutAt(width, height = 720)` in `src/test/viewport.ts` answer the two query forms the app asks,
`(min-width: Npx)` and `(min-height: Npx)`, against a window the test sets — 1280 × 720 px until a
test says otherwise, which docks every panel and opens the legend. A call naming a width alone
lays out 720 px tall. Change the size of a mounted page inside an awaited `act`.
Only a real browser proves the layout itself: the drawers, the widths and the overflow are
`e2e/layout.spec.ts`'s.

The `mapCards` plugin writes its card images into Vite's cache, under `node_modules`, and Vitest
hands any file there to Node, which cannot import an image. The `app` project inlines that folder
(`server.deps.inline` in `vite.config.ts`), so Vite's own asset handling answers, as it does in
development and in the build. A test reading an image with `sharp` reads it from its bytes: handed
a path, libvips keeps the file open on Windows, and the test's scratch folder cannot be removed.

Mount components through `src/test/render.tsx` (`renderEn` / `renderFr`) rather than Testing
Library's bare `render`: components need a `LocaleProvider`, and an explicit locale is what
makes the assertion readable.

Season behaviour — which season a page shows, the banners, the search tag — is tested, whichever
seasons the data carries, by passing `withSeasonAs(status)` from
`src/test/seasons.ts` wherever a function or page takes a `seasons` parameter. It gives a real
season, dungeons and all, the status `'preview'` or `'archived'`, behind an empty current season
numbered where it would really sit. A season is our own format, not an external input, so this is
not the kind of fake the Test Quality rules forbid. The end-to-end proof on a real preview is
`e2e/seasons.spec.ts`, which reads the preview and its dungeons from the generated data rather
than naming them; a real archive's lands when Season 3 is promoted (#64).

A health or a damage is worked out for a key, level and affix together: `keyAt(level)` from
`src/test/keystone.ts` gives one in a Fortified week, and `keyAt(level, 'tyrannical')` in the other. The
week only matters from +7 to +9.

A mob MDT lists twice under one npc id is tested with `listedTwice(dungeon)` from
`src/test/listedTwice.ts`: a real dungeon whose first trash mob has a second entry, with a name,
forces, a spell and a pack of its own. The only real case is a preview's, whose data still moves.

## Loading the codex in a test

**A test loads what it reads.** The stores start empty in every test file, as they do in the
browser. Reading a dungeon of the index before its load throws `DungeonNotLoadedError`, as
`search()` throws before `loadSearchIndex`.

- **What to call.** `loadDungeon(slug, locale)` (`src/lib/codex.ts`) for one dungeon, French too
  when the test renders or reads French; `loadEverything()` from `src/test/load.ts` for a sweep of
  every dungeon in every language; `loadSearchIndex(locale)` before `search()`.
- **Where to call it.** In a `beforeAll`. A file that reads the stores while it is collected — at
  module scope or in a `describe` body — loads with a top-level `await` instead, because no hook
  has run by then (`indicators.test.ts` is one).
- **Mounting a page.** A page that `use()`s a load suspends until the promise settles, even with
  the data already registered. Mount it with `openEn` / `openFr` from `src/test/render.tsx` (an
  awaited `act`) and reach it with `findBy`; a plain `render` does not show it, because the
  retry of a component that suspended in a synchronous `act` is never taken up.
- **Meeting a load on purpose.** A test about what shows while a dungeon loads meets the cold
  load itself, and waits with `FIRST_LOAD` (`{ timeout: 4000 }`) on its `findBy`: the first
  import of a codex module can outlast the default second while the whole suite runs. Any other
  test preloads and waits for nothing.
- **Re-rendering a suspending page.** A synchronous `act` that re-renders a `use()` page, when
  more updates follow it, may need to be an awaited `act`: React warns "suspended inside an act
  scope", and the warning breaks pristine output.
- **Each test passes alone.** Run with `-t`, a test must give the same result as in the file.
  A test that must meet an unloaded bundle says so, and sits where nothing earlier in its file
  loads that bundle.
- **Loaders built in a test.** A `CodexLoaders` table a test builds is the app's own format,
  served from the real bundles (`codex.test.ts`), so the loader's behaviour is tested without a
  fake of the data.
- **Console output of passing tests.** When an agent runs the suite, Vitest's default reporter
  hides the console output of tests that pass, so a clean run proves nothing about pristine
  output. Run with `--reporter=verbose` to see it.

## The end-to-end suite

`e2e/batch.spec.ts`, `e2e/batch-export.spec.ts`, `e2e/briefing.spec.ts`, `e2e/card-feedback.spec.ts`, `e2e/crash.spec.ts`, `e2e/drawing.spec.ts`, `e2e/drawing-tools.spec.ts`, `e2e/head.spec.ts`, `e2e/key-level.spec.ts`, `e2e/layout.spec.ts`, `e2e/loading.spec.ts`, `e2e/maps.spec.ts`, `e2e/markers.spec.ts`, `e2e/names.spec.ts`, `e2e/pinch.spec.ts`, `e2e/plan.spec.ts`, `e2e/pull-drag.spec.ts`, `e2e/pull-follow.spec.ts`, `e2e/pull-selection.spec.ts`, `e2e/pulls.spec.ts`, `e2e/rank.spec.ts`, `e2e/route-uid.spec.ts`, `e2e/routes.spec.ts`, `e2e/search.spec.ts`, `e2e/seasons.spec.ts`,
`e2e/session.spec.ts`, `e2e/share.spec.ts`, `e2e/smoke.spec.ts`, `e2e/tag-pick.spec.ts`, `e2e/text-icons.spec.ts`, `e2e/text-objects.spec.ts` and `e2e/tips.spec.ts` run
under Playwright, not Vitest. `e2e/**` is
excluded from the `app` project in `vite.config.ts` on purpose: Vitest's default `include`
(`**/*.{test,spec}.?(c|m)[jt]s?(x)`) would otherwise collect the Playwright specs too and try to
run them under node, where `page`, `browser` and the rest of Playwright's fixtures do not exist
— the same reason `relay/**` is already excluded there.

Every scenario was watched failing before it was made to pass — the standard a new scenario is
expected to meet, not a boast. One of this suite's own assumptions was wrong under exactly that
check: Playwright matches an accessible name as a case-insensitive substring by default, so
`getByRole('button', { name: 'Route' })` also matched "Open a session with this route" and
failed strict mode — `exact: true` was needed on that locator.

A second thing needed correcting, but no failing test caught it — it was an assumption, not a
lesson: `e2e/urls.ts` and `e2e/fixtures.ts` used to claim a hand-made `browser.newContext()`
inherits nothing from the config's `use` block. It inherits every key the call does not set
itself, including the runner's own default `locale: 'en-US'` — which is the only reason every
English locator in this suite ever passed, since the app resolves its interface language from
`navigator.languages` (`src/lib/i18n/context.tsx`) and French is a supported locale. A hand-made
context is worth thinking about rather than assuming either way, so `playwright.config.ts` now
pins `locale: 'en-US'` explicitly instead of leaning on an implicit default nobody had written
down. `newParticipant()` still sets the base URL and the clipboard permissions itself, which
stays deliberate: it keeps the helper readable on its own terms rather than requiring the
config's defaults to be held in mind.

**The suite's own output is not pristine, and that is recorded rather than hidden.** On some
runs with two or more tests that open a collaboration session, the relay prints a line partway
through the run — not at shutdown — that reads roughly:

```
[WebServer] X [ERROR] Uncaught Error: internal error; reference = <id>
```

It is **absent from most runs** — the full suite ran clean four times in a row — and has not
been reproduced on demand, so its absence is not a sign the line was fixed or this paragraph
gone stale. When it does show up, every test around it still passes, and it coincides with a
browser context closing — a socket closing abruptly, exactly like a real tab being closed. It
has not been diagnosed: it lives in `relay/src/index.js`, outside the plan that added this
suite, and is recorded here as an open question, not an explained one. Seeing it (when it
happens) requires redirecting the run's output to a file (`npm run test:e2e > out.txt`);
piping it into `grep` or `tail` can lose it.

**Not covered by this suite:** the five-minute idle pause. Browsers throttle a hidden tab's
timers, which would make that timing unreliable to assert on in a real one; it stays a jsdom
test with fake timers, in `useRouteDoc.test.tsx`.

## One unexplained failure in `DungeonMap.test.tsx`

`Route overlay > thickens the outline of the hovered pull` failed once inside a full `npm test`
on 2026-08-18, and has not failed since. It is recorded here for the same reason the relay line
above is: an intermittent nobody can explain is worth a paragraph, not a silence.

**The test was investigated and found sound.** Its body is synchronous throughout — Testing
Library's `render` commits inside `act`, so the DOM is settled before either query — and the
`stroke-width` it compares depends on nothing but `hoveredPull === shape.index`, two literals in
the test. The `shape` object shared across that `describe` is never mutated: the component only
reads it, and `roundedPolygonPath` copies. The file does declare its own `afterEach(cleanup)`, and
the two mounts inside the one test body deliberately coexist without it — harmless, because every
query is scoped to its own container. A probe repeating those two mounts sixty times in one
process observed a single outcome and no other: one path per container, `3.5` cold and `6` hot,
each found path inside the container it was asked of. The suite then ran green twenty times in a
row; at the one-in-three rate first seen, that is a ~0.03% coincidence.

**So the assertion as written cannot report "not greater than".** A real failure at those lines
would have to be something else wearing their line numbers — a `TypeError` from a `querySelector`
that returned `null`, or a harness-level error charged to whichever test was running. The
five-second default timeout is not a candidate either: the test takes ~74 ms. **If it ever fails
again, keep the error text.** That, and not the line number, is what would identify it.

The investigation did turn up one real thing, not the cause but worth removing: the Route overlay
tests used to reach their pull outline as the overlay's first `svg path`, which is only the pull's
**because they pass `showPackOutlines: false`**. Packs are drawn before pulls, so with them on —
as route mode has them — that selector reads a pack's outline instead, and a hover assertion
written on it would pass on the wrong element. Each pull's `<g>` now carries `data-pull`, the same
kind of landmark as `data-clone` on a blip, and those tests ask for the pull by index. The
`showPackOutlines: true` case is now covered rather than avoided.

Counting paths, as the Pack outlines tests do, was never affected: they assert a total, not which
one came first.
