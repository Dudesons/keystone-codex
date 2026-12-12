# Pick the season, and publish the next one as a preview — design

**Goal:** a reader picks the season the codex shows, by expansion and number. The next season goes
on the site before it goes live, marked as a preview. Current, preview and archived seasons stay
one site, built and deployed as today.

**Why now:** Season 3's PTR opened on 2026-12-03, and MDT's `ptr-12.2` branch already carries its
pool. #63 keeps every season in the app but knows two states: a dungeon the current season lists,
and an archived one. Published today, a Season 3 dungeon would wear the "archived" banner.

**Tracks:** Dudesons/keystone-codex#68. Season 3 itself is #64.

**Depends on:** #63, as PR #67 — the season list, `seasons.json`, each dungeon's `mdtVersion`, and
the archive banner this design generalises.

## The decision: a season has a status, and the reader picks one

A season is **current**, **preview** or **archived**. Exactly one season is current, at most one is
a preview, and every other is archived. The home page and `/tips` show one season at a time,
picked in a menu that takes the place of the home page's eyebrow. The address carries the pick.

The status is named `current`, not `live`: `CURRENT_SEASON` and `currentSeason()` already use that
word, and one idea gets one name. "Not live yet" stays the reader's wording.

Rejected:

- **A second deployment for the preview.** `.github/workflows/deploy.yml` builds one `dist/` from
  one ref, and GitHub Pages serves one site per repository. Building two refs into one artifact is
  plumbing the status makes unnecessary.
- **Reading every season from MDT's development branch.** One source, but the current season would
  show alpha data.
- **Keeping #63's folds beside the picker.** Two paths to one season. The picker replaces them, and
  `ArchivedSeason` goes.
- **Remembering the pick in the browser.** A shared link would not say which season it shows, and a
  reader could stay on the preview without knowing.
- **A picker on every page.** A dungeon has one address whatever the season, so picking a season
  from a dungeon's page could only leave that page.

## 1. Configuration — `scripts/config.mjs`

```js
/** The season the app leads with. */
export const CURRENT_SEASON = 'midnight-2'

/** The next season, published before it goes live; null when there is none. */
export const PREVIEW_SEASON = null

/** A checkout of MDT's development branch: the only source a preview season is read from. */
export const MDT_PREVIEW_PATH = process.env.MDT_PREVIEW_PATH || null
```

- A preview season is declared in `SEASONS` like any other, with its own `mdtFolder` and `dungeons`.
- `MDT_PREVIEW_PATH` names the checkout's root, the folder holding `MythicDungeonTools.toc`. It has
  no candidate list: a checkout lives wherever its owner put it. On `ptr-12.2` the `.toc` sits at the
  repository's root and Season 3's eight files sit in `Midnight/`, so a checkout has the installed
  addon's layout, and `mdtFolder: 'Midnight'` works unchanged.
- `MDT_EXPANSION` still overrides the current season's folder, and only it.
- `validateSeasons` also refuses a `PREVIEW_SEASON` that names no season, and one equal to
  `CURRENT_SEASON`.

**Publishing a preview:** declare the season, point `PREVIEW_SEASON` at it, run `npm run data`
with `MDT_PREVIEW_PATH` set.

**Promoting it at release:** point `CURRENT_SEASON` at it, set `PREVIEW_SEASON` to `null`, let the
installed MDT update, run `npm run data`. The season is re-extracted from the release, and the
previous one freezes on its committed files, as #63 already provides.

## 2. Generated data — `src/data/generated/`

| File | Change |
| --- | --- |
| `seasons.json` | `current: boolean` gives way to `status: 'current' \| 'preview' \| 'archived'`. Order: the current season, the preview, then the archived seasons, most recent first. |
| `<slug>.json` | A preview dungeon's `mdtVersion` is the checkout's `.toc` version: `6.4.0-alpha1` on `ptr-12.2`. |
| `dungeons.json` | Rows follow the season order above. A dungeon both the current season and the preview list gets one row, built from the current season's data. |
| `mdt.json` | Unchanged: it describes the current season's extraction, which the site footer cites. |
| `spells.json`, `npcs.json` | Unchanged: `fetch:assets` already covers every dungeon. |

**Preview data never replaces current data.** A file the current season and the preview both list
is extracted once, from the current season's source. Season 3 shares no dungeon with Season 2; a
later pool may.

## 3. The pipeline — `npm run data`

| Step | Change |
| --- | --- |
| `extract` | The current season from `MDT_PATH`, as today. The preview from `MDT_PREVIEW_PATH` when it is set; otherwise rebuilt from its committed `<slug>.json`, like an archived season, with a warning. When no committed file exists either, the error names `MDT_PREVIEW_PATH`. A dungeon with no mobs is written with an empty `enemies`, and its log line reads "no mobs yet" instead of a force coverage. |
| `build:maps` | The current season's tiles from `MDT_PATH`, as today. The preview's from `MDT_PREVIEW_PATH` when it is set; otherwise its digests carry forward, like an archived season's. A preview dungeon without tiles — a `textureFolder` of `null`, or a folder the checkout lacks — is skipped with a warning and gets no map. For the current season, missing tiles stay an error. |
| `mdt:report`, `scaffold` | The current season and the preview. `currentRows` (`scripts/season-index.mjs:122`) gives way to `extractedRows`, so cards can be written during the preview, and the report shows what moved each time the branch does. |
| `fetch:assets` | Unchanged. |

Which source each season reads from moves into a pure function in `scripts/season-index.mjs`, since
`extract-mdt.mjs` runs `main()` on import and cannot be tested. The skip-or-throw decision for a
missing tile folder becomes a pure function in `scripts/map-cache.mjs`, beside `rebuildReason`.

**Checked against `ptr-12.2` on 2026-12-12.** Our `parseDungeon` reads Thraegar's Stand into an
empty enemy list, a `totalCount` of 0, a `textureFolder` of `null` and no `mapID`, without a warning.
Today `build:maps` would fail on it, at `path.join` with `null`, and on The Underrot, Iron Docks and
The Stonecore, none of which has tiles in the branch's `Midnight/Textures/` (The Underrot's
`textureFolder` already reads `null` there). The app reads neither `mapID` nor `textureFolder`.

## 4. What readers see

**The picker — home page and `/tips`**

- A native `<select>` in the eyebrow's place: one `<optgroup>` per expansion, one option per
  season, reading "Midnight · Season 2", "Midnight · Season 3 — preview" or
  "Midnight · Season 1 — archived". Closed, it reads like today's eyebrow.
- With one season, the eyebrow stays text, exactly as today, and `Home.test.tsx`'s pin holds. The
  menu appears once a preview or an archive exists.
- `/tips` has no eyebrow today. It gains the same picker above its title.
- Picking a season writes `?season=<id>`: `#/?season=midnight-3`, `#/tips?season=midnight-3`.
  Without the parameter, or with an id that names no season, the page shows the current season.
  The current season never carries the parameter, so today's links keep working unchanged.
- The home page's "Tips" link and `/tips`' "←" keep the parameter.

**Home and `/tips`**

- They show the picked season alone: its grid and its dungeon count, or its tips. `ArchivedSeason`,
  `archivedSeasons` and `getTipsBySeason` go; `getSeasonTips` already takes a season.
- A preview season shows a banner above its grid or its tips: "Midnight · Season 3 — preview, not
  live yet · mobs, positions and routes may change before release". An archived season shows
  "Midnight · Season 1 — archived", the existing `season.archived` text. Neither names an MDT
  version: each dungeon carries its own, and its page shows it.

**A dungeon's page**

- `ArchiveBanner` becomes `SeasonBanner`. It shows nothing for a current dungeon and #63's text for
  an archived one. A preview dungeon reads "Midnight · Season 3 — preview, not live yet · MDT dev
  data 6.4.0-alpha1 · routes target MDT's development version", with the dungeon's own
  `mdtVersion`.
- A dungeon's season, for its banner and its back link, comes from `seasonOf(slug)`, which replaces
  `archivedSeasonOf`. It returns the current season if that season lists the dungeon, otherwise the
  preview if the preview lists it, otherwise the most recent archived season listing it.
- "←" (`src/components/DungeonHeader.tsx:54`) goes to `/` for a current dungeon, and to
  `/?season=<id>` for any other.
- The route tab works as on any dungeon, import and export included.

**A dungeon with no data yet**

- **No mobs:** its home card shows "Data coming" in place of the boss, pack and forces counts.
  Its overview and its codex say that MDT's development version has no mobs for it yet.
- **No map:** its home card and its map show a "Map coming" placeholder. The image's `onError`
  decides. No file records which maps exist; the browser already reports the one fact that
  matters, which is that the image failed to load. Its mobs, when it has some, still draw on the
  map.

**Search**

- The ranking is unchanged: the open page's dungeon first, then the current season, then the name.
- A hit outside the current season carries its season and status: "Midnight S2" when archived,
  "Midnight S3 · preview" for the preview.
- The picked season leaves the ranking alone. The palette opens on every page, and the parameter
  lives on two of them, so ranking by it would change from page to page.

**Strings:** English and French for the picker's label, the status suffixes, both preview banners
and the "coming" placeholders. Expansion names still come from the data.

## 5. Testing

TDD throughout, on real data; the `testing` skill governs the details.

**Unit (node)**

- `validateSeasons`: the two new refusals.
- `buildSeasonIndex`: each season's status; the order current, preview, archived; a file both the
  current season and the preview list, indexed once with the current season's data.
- Each season's source: `MDT_PATH`, `MDT_PREVIEW_PATH`, or the committed files; and the error when
  the preview has neither a path nor committed files.
- The skip-or-throw decision for a missing tile folder, for each status.
- Thraegar's Stand's `ptr-12.2` file, committed as a fixture, parses into an empty enemy list.
- `src/lib/seasons.ts`: `seasonOf`, and resolving `?season=` to a season, unknown ids included.
- `src/lib/search.ts`: the preview's tag.
- `src/lib/tipIndex.ts`: one season's tips.

**Integration (jsdom)**

- `withCurrentArchived()` (`src/test/seasons.ts`) becomes `withSeasonAs(status, season)`: a real
  season, given that status, behind an empty current season. It stays the only season list a test
  builds.
- The picker: absent with one season, so today's eyebrow test stays as it is; present otherwise;
  picking writes `?season=`; an unknown id falls back to the current season.
- The home page and `/tips` for a picked season; the banner for each status; the back link's
  target.
- The "coming" states, on a real dungeon whose enemies are emptied, as `doctoredLookup` already
  does, and on a map image that fires `error`.

**End-to-end:** "pick the preview, see the address change and the banner" needs a real preview,
so it lands with Season 3's preview (#64). The archive scenario lands at the release, on the first
real archived season.

## 6. Documentation

- `CLAUDE.md`:
  - "Nothing is hardcoded for one expansion" gains `PREVIEW_SEASON`.
  - "An archived season is never re-extracted" says the current season and the preview are the
    ones read from MDT.
  - A new invariant: **preview data never replaces current data, and a preview season is read only
    from `MDT_PREVIEW_PATH`.**
  - "Deployment is manual" stays. Whether it changes belongs to #70.
- `README.md`: the picker, what a preview is, and how to check out MDT's development branch and
  point `MDT_PREVIEW_PATH` at it.
- `.claude/skills/mdt-pipeline/SKILL.md`: the preview source, and the gaps a preview tolerates.
- `.claude/skills/mdt-update/SKILL.md`: promoting a preview at release.
- `.claude/skills/testing/SKILL.md`: `withSeasonAs`.
- The `ABOUTME` lines this makes incomplete or false: `src/components/DungeonGrid.tsx`'s, which
  mentions the folds, and `scripts/config.mjs`'s, which lists what the file holds.

## 7. Rollout

1. **#63**, as PR #67, merges first.
2. **#68**: this design's mechanics, with no preview configured. The site looks the same.
3. **Season 3 as a preview** (#64, first half): `midnight-3` in `SEASONS`,
   `PREVIEW_SEASON = 'midnight-3'`, `npm run data` with `MDT_PREVIEW_PATH` on a `ptr-12.2`
   checkout, scaffolded cards, the preview end-to-end scenario, then a deploy. To check there: what
   `fetch:assets` does with a spell or a creature only the PTR has.
4. **Season 3 made current** at MDT's 12.2 release (#64, second half): the promotion in §1, and
   the archive end-to-end scenario.

## Out of scope

- Extracting in CI from MDT's repository, and publishing as MDT releases: #70, with its own design.
- Loading a dungeon's data when its page opens: #69.
- More than one preview season at a time.
- A picker on a dungeon's page.

## Accepted limits

- **The preview shows positions known to be wrong.** On `ptr-12.2`, the dungeons brought back from
  older expansions carry positions from before their rework, and two dungeons have no mobs at all.
  The banner says so: that is the price of publishing early.
- **The bundle grows by a season's data.** At 921c9cf the app's one chunk weighs 2,078 KB minified
  and 555 KB gzipped. Spell labels, cards, dungeon files and creature labels account for about
  1,425 KB of it (489, 731, 172 and 33 KB). A season with as many written cards as Season 2 adds
  about as much again. #69 tracks loading a dungeon's data on demand.
- **A preview dungeon's route imports only into MDT's development version**, and may stop
  importing if MDT renumbers the dungeon before release. The banner says so.
- **A preview that brings back an archived dungeon rewrites its file**, so the archive shows the
  preview's data too, under the preview's banner. #63 already does the same for a dungeon the
  current season brings back. Only current data is protected from preview data.
- **Spell labels stay one snapshot per id**, as in #63: a spell retuned for Season 3 shows its new
  text in Season 2's archive too.
