# Load a dungeon's data when its page opens — design

**Goal:** the app's main chunk carries code, the season list and the dungeon index, and nothing
else. A dungeon's data, its cards and the labels of its spells and creatures arrive when a page
needs that dungeon. The home page and the search palette read small indexes computed at build time.

**Why now:** every season adds its share to the one chunk, and an archived season never leaves it.
Season 3 is published as a preview (#73) with scaffolded cards. When it is promoted (#64, step 2)
its cards are written in both languages while Season 2 stays in the chunk. Vite warns on every build.

**Tracks:** Dudesons/keystone-codex#69.

## Measured

At 43ebc1f, `npm run build` (Vite 6.4.3) emits one JavaScript chunk of **2,722.67 kB, 680.60 kB
gzipped**. Split by source, with a throwaway Vite config that only assigns modules to named chunks
(kB minified / gzipped):

| Source | min | gz |
| --- | ---: | ---: |
| `spells.json`, both languages | 703 | 134 |
| Cards, English | 574 | 120 |
| Cards, French | 364 | 98 |
| The 16 dungeon files, with `dungeons.json`, `seasons.json` and `mdt.json` | 330 | 85 |
| `npcs.json` | 48 | 11 |
| `content/__fixtures__`, shipped to production | 7 | 3 |
| Dependencies: react-dom 181, yaml 98, yjs 66, pako 48, marked 40, react-router 39, lib0 22, … | 513 | 164 |
| Application code | 195 | 58 |

Data is about 2,030 kB of the 2,723. Two findings shape the split:

- **A dungeon's spells follow from its own file.** No card names a spell outside its dungeon's MDT
  list, checked on all 16 dungeons. The set a dungeon needs is the one `collectSpellIds`
  (`scripts/spell-ids.mjs`) already defines: its mobs' spells and its points of interest's.
- **274 of the 1,347 spells in `spells.json` (172 kB) belong to no dungeon.** `mergeLabels` keeps
  every label it ever fetched, on purpose. Splitting by dungeon stops shipping them without touching
  the pipeline.

Per dungeon, measured by serialising the parts with `JSON.stringify` and gzipping them:

| | min | gz |
| --- | ---: | ---: |
| Season 2 base (MDT file, English cards, labels), gzipped as one | 74–121 | 20–32 |
| Season 2 French overlay (French cards, French spell labels), the two gzipped apart, so an upper bound | 53–87 | 15–24 |
| Season 3 base, cards still scaffolded, for the six dungeons MDT populates | 55–110 | 11–21 |

What stays in the main chunk once data leaves, from the same kind of throwaway config:

| Change | Main chunk min / gz | Vite's 500 kB warning |
| --- | ---: | --- |
| Data out, nothing else | ~710 / ~222 | stays |
| … and frontmatter parsed at build, so `yaml` leaves the browser | ~611 / ~191 | stays |
| … or the dungeon page behind `lazy()`, `yaml` kept | ~481 / ~151 | gone, barely |
| **Both** | **~383 / ~120** | **gone** |

The dungeon page's own chunk weighs ~228 / ~72: yjs, pako, lib0, y-websocket, y-protocols, the map,
the route editor and the MDT codec. The briefing and `/tips` weigh 6.5 and 1.6 kB and stay in the
main chunk. These figures overstate the main chunk slightly: the throwaway config resolved
react-router's development build, which the real build does not.

## Decisions

### 1. The home page and the search read indexes computed at build time

The home cards need, per dungeon, the written-card count, the timer, the summary, the boss count
and whether MDT has mobs. The search needs every mob's names and its spells' names. Both are small,
and both are computed by running the app's own functions at build time.

Rejected: **the consumers load the dungeons they span.** No build-time machinery, but the Season 2
home page would still download ~580 kB gzipped, and the first search ~710 kB, growing with every
season. Only the build-time indexes make the home page light.

### 2. One base chunk per dungeon, plus one chunk per translated language

The base carries the MDT file, the base-language cards and the English labels; everyone loads it.
Each translated language adds one chunk per dungeon with its cards and its labels; only its readers
load it, alongside the base. Today that means `fr`.

A translation never stands alone: it is layered over the base field by field, and labels fall back
to English. So the French chunk does not copy the base. That way, editing an English card
invalidates the base alone, and a third language costs readers of the other two nothing. An
English reader's Season 2 dungeon drops from ~45 to ~27 kB gzipped, on average.

The price: switching language on a dungeon waits for that language's chunk the first time.

Rejected: **one chunk per dungeon holding both languages.** Simpler, and switching language stays
instant, but every added language would weigh on every reader.

### 3. A failed load shows a message and a Reload button

After a deploy, GitHub Pages serves only the new content-hashed files, so a tab opened before it can
ask for a chunk that no longer exists. A dropped connection looks the same.

Rejected: **reloading automatically on `vite:preloadError`.** It loops when a chunk is genuinely
missing, and it would cut a collaborative route session without warning.

### 4. Frontmatter is parsed at build time, and the dungeon page is behind `lazy()`

Both, in this change: the table above shows that neither is enough alone. `yaml` is imported by
`content.ts` only, to read frontmatter, and the plugin reads every card anyway. The dungeon page
reuses the loading state and the error boundary the data needs.

### 5. Editing `src/lib/` restarts the development server

Computing the indexes with the app's own functions means `vite.config.ts` imports a large part of
`src/lib/`. Vite restarts the development server when a config dependency changes
(`handleHMRUpdate` in Vite 6.4), and Vitest in watch mode reruns everything. Cards are not config
dependencies: editing one still updates the page without a rebuild.

Rejected: **Vite's `runnerImport`**, which runs a module without making it a config dependency, but
is marked experimental; **a hand-rolled esbuild bundle at build time**, more machinery for the same
result.

## Design

### Build: the `codexData` plugin

A Vite plugin, declared in `vite.config.ts`, replaces both eager `import.meta.glob` calls. It reads
the files the app reads today — `src/data/generated/` and `content/` — and changes neither the
extraction pipeline nor any committed file. It serves virtual modules:

| Module | Holds | Loaded |
| --- | --- | --- |
| `virtual:codex/base/<slug>` | the MDT file, the base cards with their frontmatter parsed, the English labels of the dungeon's spells and creatures | when a page needs the dungeon |
| `virtual:codex/locale/<locale>/<slug>` | that language's cards, parsed, and its labels | with the base, for a reader of that language |
| `virtual:codex/loaders` | `{ dungeons, search }`: per dungeon, the `import()` of the two above; per language, the `import()` of its search index | main chunk |
| `virtual:codex/home-cards` | per dungeon and language: written and total cards, timer, summary, boss count, whether it has mobs | main chunk, a few kB |
| `virtual:codex/search/<locale>` | the search palette's index | when the palette opens |

- `loaders` lists every dungeon in `dungeons.json` and every folder under `content/`. Tests keep
  loading `__fixtures__` through the real path; in production its chunk is emitted and never
  requested.
- A language module exists for every non-default language in `LOCALES`, empty when nothing is
  translated, so adding a language needs no change here.
- `home-cards` and `search` are computed by registering every dungeon module in the build process
  and calling the app's functions: `contentProgress`, `getDungeonContent` and `getHighlights` for a
  home card, `buildIndex` from `search.ts` for the search. One implementation.
- `splitFrontmatter` moves to a small module the plugin and `content.integrity.test.ts` share.
  Nothing the browser loads imports `yaml`.
- Adding, editing or deleting a card or a generated file drops every codex module and reloads the page, rather than
  tracing which modules read that file. The comment in `content.ts` says so.

The plugin's modules run in Node, so the parts of `src/lib/` it imports must not use
`import.meta.glob` or `import.meta.env` at module scope. A violation fails `npm run build` and
`npm test` at once. CLAUDE.md states the rule.

### Runtime: a synchronous API behind a load

- `loadDungeon(slug, locale)` imports the base module and, for a non-default language, the
  language module, in parallel, and registers them with `data.ts` and `content.ts`. The promise is
  kept per dungeon and language, so React's `use()` receives the same one on every render.
- The getters keep their signatures: `getLookup`, `getDungeon`, `getMobContent`,
  `getDungeonContent`, `contentProgress`. A dungeon that exists but is not loaded makes them throw,
  naming the dungeon. Returning `undefined` would let "a mob with no entry still renders" hide the
  bug behind a page of empty cards.
- `getSpell` and `getNpcLabel` stay keyed by id. A spell of an unloaded dungeon reads like a spell
  Wowhead never answered for, and nothing can tell the two apart; tests that assert names cover it.
- `search()` keeps its signature and reads the loaded index, throwing when none is loaded.
- `loadDungeon` takes the loader table as a parameter, defaulting to the real one, the way the
  functions in `seasons.ts` take the season list. Tests use it to exercise a failed import.

### Runtime: React

- `App.tsx` wraps the routes in `<Suspense>` and an error boundary, and loads `DungeonPage` through
  `lazy()`.
- Each page states what it loads, through `use()`: `HighlightsPage` and `DungeonPage` their dungeon,
  `TipsIndex` its season's dungeons. The home page loads nothing.
- The search palette opens at once; its result list reads "Loading…" until the index arrives.
- `HashRouter` already wraps every navigation in `startTransition` (react-router, unless
  `useTransitions` is `false`), so the previous page stays on screen while the next one loads. The
  fallback shows only on a direct link or a first load. `setLocale` is wrapped the same way.
- A home card starts `loadDungeon` on pointer enter and on focus. It leads to the briefing, which
  stays in the main chunk, so there is no route chunk to start.

### Runtime: failures

- The loader turns a failed `import()`, of data or of the lazy page, into a `CodexLoadError`.
- The boundary renders, for a `CodexLoadError`, a message saying a new version may have been
  published or the connection dropped, and a **Reload** button. Any other error is re-thrown as is:
  a bug is not dressed up as a network problem.
- The search palette keeps its own failure. When its index will not load, the same message, worded
  for search, and a **Reload** button take the place of its results, and the page behind it stays
  mounted: thrown to the boundary, the failure would replace that page and end the collaborative
  route session it may hold. Any other error is thrown as is.
- `vite:preloadError` is left alone: by default Vite rejects the import, which reaches the boundary.

### Consumers

| Consumer | Change |
| --- | --- |
| `DungeonGrid` / `DungeonCard` | Reads its `home-cards` entry instead of recomputing from a `Dungeon`. The entry comes from a function in `src/lib/` calling the same three functions the card calls today. The field is not named `bosses`, so it cannot be confused with `DungeonSummary.bosses`, MDT's count. |
| `search.ts`, `SearchPalette` | `buildIndex` emits serialisable entries: `npcId`, the English name and `displayId` replace `enemy: Enemy`. Ranking, folding and season tags are unchanged. If the index is heavy, the folded strings are recomputed on load instead of stored. |
| `TipsIndex` | Loads its season's dungeons, then calls `getSeasonTips` unchanged. |
| `HighlightsPage`, `DungeonPage` | Tell an unknown dungeon from `dungeonList` rather than from `getLookup`, then load their dungeon. Everything below them is unchanged, `useRouteDoc` included. |
| `SiteFooter`, `SeasonBanner`, `seasons.ts`, `route.ts`, `useRouteDoc` | Unchanged: they read `dungeonList`, `seasonList` and `mdtRelease`, which stay in the main chunk. |
| `data.ts`, `content.ts` | The module-level loading becomes registration functions. The header comment of `data.ts`, which justifies loading everything up front, is rewritten. |

## Testing

TDD throughout, against the real data, with no mocks.

**Unit (node)**
- The plugin on the committed data: a real dungeon's base module carries exactly its spells (mobs and
  points of interest), its creatures and its base cards; its French module only French cards and
  French labels; no orphan spell ships; `__fixtures__` yields cards and no dungeon; `loaders` covers
  every dungeon of `dungeons.json` and every folder of `content/`.
- `home-cards` on known real values, such as the three bosses of Den of Nalorakk where MDT flags four.
- The search's existing tests, now running over the build-time index, prove it matches.
- Loading: a getter throws on an unloaded dungeon and answers once `loadDungeon` resolves; a
  language adds its module; the promise keeps its identity; a failed import becomes a
  `CodexLoadError`.

**Integration (jsdom)**
- Every test file that reads the getters directly loads the dungeons it uses in a `beforeAll`. About
  29 files, one or two lines each; no assertion changes.
- `DungeonPage`, `HighlightsPage`, `TipsIndex` and `App` render their content once loaded.
- The home page renders from `home-cards`. Its "Data coming" case keeps a real dungeon's card with
  `hasMobs` turned off, as it keeps a real dungeon with its enemies emptied today: the end-to-end
  scenario on a preview dungeon with no mobs skips once MDT populates them all, and leaves that
  sentence to this test. `home-cards` itself is checked on Thraegar's Stand while it is empty.
- The palette shows "Loading…", then results. Switching language keeps the page, then shows French.
- The boundary shows the message and the Reload button for a `CodexLoadError`, and lets any other
  error through.

**End-to-end (Playwright, the real build under `/keystone-codex/`)**
- The existing scenarios open dungeon pages on the production build, under the deployed sub-path:
  they prove the chunks load from relative paths.
- New: the home page downloads no dungeon chunk; opening a dungeon downloads its base, plus its
  French module only when the interface is in French. That is #69's functional proof, and the guard
  against a return to eager imports, since Vite's warning does not fail CI.
- New: a chunk answered with a 404 through `page.route`, as GitHub Pages does after a deploy, shows
  the message and the Reload button. This simulates the network, not our code.

## Documentation

- **CLAUDE.md:** an invariant on per-dungeon loading and the build-time indexes; the rule that what
  the plugin imports from `src/lib/` runs under Node; the plugin's row in "Where things live".
- **`.claude/skills/testing`:** loading a dungeon in a test; the new scenarios.
- **`.claude/skills/i18n`:** the table says cards are read through a Vite glob; adding a language
  now also yields its chunk per dungeon, with nothing to change in the plugin.
- **`.claude/skills/mdt-pipeline`:** the plugin reads the generated files; `spells.json` is no
  longer shipped whole.
- **README:** checked for anything about loading.

## Costs accepted

- A failure mode that did not exist: a stale chunk after a deploy. The boundary handles it.
- The main chunk's hash still changes whenever any dungeon changes, since `loaders` embeds the
  hashed file names. A returning reader downloads ~120 kB gzipped of code plus the changed dungeon
  after a deploy, instead of 681 kB.
- A map point's own words travel with the MDT file in every language (`info.text` on the dungeon's
  points), so each base chunk carries all of them and every reader loads them: at most ~0.7 kB per
  dungeon (Maisara Caverns), and each added language adds its share.
- A development server restart, rather than a reload, when `src/lib/` changes (decision 5).
- In development, editing a card reloads the page instead of updating it in place.

## Out of scope

- Prefetching from search results.
- Dropping the orphan spells from `spells.json`: the pipeline keeps them on purpose; they simply
  stop shipping.
- Switching to `runnerImport` once Vite marks it stable.
