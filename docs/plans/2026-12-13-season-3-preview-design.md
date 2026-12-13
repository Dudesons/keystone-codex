# Publish Midnight Season 3 as a preview — design

**Goal:** Season 3 goes on the site as a preview, read from MDT's `ptr-12.2` branch, while Season 2
stays current. A reader picks it in the season menu, opens its dungeons, plans routes on them, and
sees on every page that the data is not live yet.

**Why now:** the 12.2 PTR opened on 2026-12-03, and MDT carries the Season 3 pool on `ptr-12.2`
(draft PR Nnoggie/MythicDungeonTools#800, `6.4.0-alpha1`). #71 shipped everything a preview needs
in the app, but declared none, so the live site shows no menu.

**Tracks:** step 1 of Dudesons/keystone-codex#64. Step 2, making Season 3 current at MDT's tagged
12.2 release, stays open there.

**Depends on:** #67 and #71, both merged: the season list, the `preview` status,
`MDT_PREVIEW_PATH`, `seasonSources`, `seasonTileRoots`, the menu, the banner and the "coming"
placeholders.

## The decision: declare the preview, and teach the pipeline what Season 3 brings

`midnight-3` joins `SEASONS` and becomes `PREVIEW_SEASON`. Its data is extracted, labelled, mapped
and committed like the current season's, and the parser learns the crowd control and map points
Season 3 is the first to use. Cards are scaffolded, not written.

Rejected:

- **Writing the cards now.** On `ptr-12.2` the reworked dungeons still place their mobs where they
  stood before the rework, and two dungeons have no mobs at all. Cards written now would be rewritten
  at the release. They are written in step 2, from the release's data.
- **Lightening the bundle first (#69).** The preview takes the main chunk from 2,131 kB to 2,526 kB
  (gzip 569 → 660 kB, +16%). #69 is the right fix and does not depend on this work, while the preview
  is worth most while the PTR is open.
- **Drawing MDT's door to another floor (`mapLink`).** The codex flattens a dungeon's floors (#19),
  so a door leading to another floor would lead nowhere.
- **Translating MDT's unlock conditions** ("Unlocks after defeating Grimrail Enforcers"). Left out
  on the premise that they exist in English only, so that a French version, naming game creatures,
  would have to be typed into a dictionary, against the i18n rule that no game term is translated
  by hand. **That premise was wrong.** The dungeon file holds MDT's English key, and MDT translates
  it in its own `Locales/<client>.lua` files ("Se déverrouille après avoir vaincu les Massacreurs du
  Tristerail"), which the extraction reads since #75. The map's tooltips have shown them, in the
  reader's language, since 2026-12-13.

## Measured before designing

A spike ran the whole chain in a throwaway worktree of `main`, with `midnight-3` declared and
`MDT_PREVIEW_PATH` on a checkout of `ptr-12.2` at `c5c9ceb` (`6.4.0-alpha1`). Nothing from it is
kept; these are its results, through the production scripts:

| Step | Result |
| --- | --- |
| `extract` | 16 dungeons extracted, 16 indexed. Season 3: six populated, Thraegar's Stand and The Stonecore `no mobs yet` |
| Parser warnings | `CC_ORDER`: `Control Undead` (The Underrot), `Scare Beast` (Uldaman). `POI_TYPES`: `mapLink` (Magisters Terrace), `tuSkip` (The Underrot), `graveyard` (Iron Docks, Uldaman), `ironDocksIronStar` ×3 (Iron Docks), plus `genericAssignablePOI` (#55) |
| `fetch:assets` | 455 spells and 156 creatures fetched with the query it already sends (`dataEnv=1`), every one resolved. The only unresolved id is 1300666, as before |
| `build:maps` | Magisters Terrace, Maisara Caverns, Sanguine Depths and Uldaman built (+1.4 MB); Thraegar's Stand, The Underrot, Iron Docks and The Stonecore without tiles, so "Map coming" |
| `scaffold` | 164 files: 156 mob cards and 8 `_dungeon.md` |
| `npm test` | 6 failures, the ones #71 predicted, before and after scaffolding |
| `npm run build` | main chunk 2,526 kB (gzip 660 kB), against 2,131 kB (gzip 569 kB) on `main` |

Wowhead resolves every Season 3 spell MDT lists today. That is consistent with the returning
dungeons reusing their old data on `ptr-12.2`, though nothing here says which game build
`dataEnv=1` reads, and nothing needs to: a spell Wowhead cannot resolve, from a later refresh or
otherwise, appears on `fetch:assets`' "Unresolved spells" line, which the `mdt-update` skill
already says to read.

## 1. Source and configuration

- The source is a clone of `ptr-12.2`, outside the repository. `MDT_PREVIEW_PATH` names its root;
  nothing in the repository names the folder.
- In `scripts/config.mjs`, `midnight-3` is appended to `SEASONS`, with `mdtFolder: 'Midnight'` and
  its eight files in the order of MDT's own list, `{170, 153, 154, 22, 41, 33, 171, 51}`
  (`Modules/DungeonSelect.lua`): `ThraegarsStand`, `MagistersTerrace`, `MaisaraCaverns`,
  `TheUnderrot`, `IronDocks`, `SanguineDepths`, `TheStonecore`, `UldamanLegacyOfTyr`.
  `PREVIEW_SEASON` becomes `'midnight-3'`.

## 2. The parser — `scripts/mdt-dungeon.mjs`

- **`CC_ORDER`** gains `Control Undead`, after `Shackle Undead`, and `Scare Beast`, after
  `Hibernate`. An unknown characteristic is kept, but listed after every known one, `Taunt`
  included, and every extraction warns about it. Without them The Underrot's and Uldaman's mobs
  would show that crowd control out of the codex's order.
- **`POI_TYPES`** gains `graveyard`, `tuSkip`, `ironDocksIronStar` and `mapLink`. Its comment says
  it lists the types the map knows how to draw, which `mapLink` will not be. The comment becomes
  the list of types the codex knows; the app decides which it draws. Every POI stays in the data as
  MDT wrote it.
- **`POI_SPELLS`**, new: `{ ironDocksIronStar: 167299 }`. MDT names no Iron Star in the dungeon
  file; its POI code shows spell 167299 in the star's tooltip
  (`Modules/Pointsofinterest.lua`, `MDTTooltip:SetSpellByID(167299)`). The extraction writes that id
  as the POI's `info.spellId`, the field a `genericItem` already uses, so `collectSpellIds` fetches
  its label and the app draws it with the code that draws items.

## 3. `mdt.json` and `mdt:report`

- **`mdt.json` gains `preview: { version }`** when a preview is declared. The version is read from
  the preview's dungeon files (`mdtVersion`), not from the checkout, so an extraction run without
  `MDT_PREVIEW_PATH`, which rebuilds the preview from its committed files, keeps it. The top-level
  `version` stays the current season's: it is the release players have. The field is optional, so
  an older revision's `mdt.json` stays readable.
- **`mdt:report` compares both seasons.**
  - Its warning that the base and the working tree report the same MDT fires only when neither
    version moved.
  - When only the preview moved, the file is named `<date>-preview-<from>-to-<to>.md`.
  - Otherwise it keeps today's `<date>-<from>-to-<to>.md`, and the title names the preview's
    versions too.
  - A base with no preview reads its preview version as `none`.
- The naming and the warning are decided in `mdt-report-md.mjs`, which is pure and already tested.
- The version is the only name a refresh has. If MDT's development branch moves without changing
  its `## Version:`, the report cannot tell that refresh from no update: it warns, and is named
  after the release's versions. The `mdt-update` skill says so, and points at the data's diff.

## 4. The extraction log

`no mobs yet` is how a preview dungeon MDT has not populated reads. An empty dungeon of the
**current** season is an MDT format change or a broken file, so it gets the line it got before #71:
`forces=0/<total> (0%)  <-- not enough forces`. The choice is made by a pure function, given the
dungeon and its season's status.

## 5. What gets committed

After `npm run data` with `MDT_PREVIEW_PATH` set:

- the eight `<slug>.json`, and `dungeons.json`, `seasons.json` and `mdt.json`;
- `spells.json` and `npcs.json`, with their new icons and portraits under `public/`;
- the four new maps and `public/maps/source-digests.json`;
- the 164 scaffolded files under `content/`;
- the report `docs/mdt-updates/<date>-preview-none-to-6.4.0-alpha1.md`. Every Season 3 dungeon
  appears in it at severity 4, "to write".

## 6. The app

**Map points** (`PoiLayer`, `PoiTooltip`), in the circle every POI already uses:

| Type | On the map | Tooltip |
| --- | --- | --- |
| `graveyard` | `✝` | "Graveyard" / "Cimetière" |
| `tuSkip` | `»` | "Shortcut" / "Raccourci" |
| `ironDocksIronStar` | spell 167299's icon | its name ("Launch Forward" / "Propulsion en avant"), description, and "usable item" |
| `mapLink` | not drawn | — |
| any other, `genericAssignablePOI` included | `?`, as today (#55) | as today |

The "usable item" line stays on items. A graveyard or a shortcut shows its title alone, as the
dungeon entrance does. "Graveyard" and "Shortcut" are interface words, like "Dungeon entrance", so
they get `map.*` keys in `en.ts` and `fr.ts`.

**The footer.** Without a preview, its sentence is unchanged. With one, it cites both:
"… Mythic Dungeon Tools 6.3.35 (Midnight · Season 2) and 6.4.0-alpha1 (Midnight · Season 3 —
preview)". The season names come from the menu's `season.option` and `season.preview` templates, so
no game term enters the dictionaries. The preview's version is `mdtRelease.preview.version`.

**Unchanged:** the menu, the note, the banner, "Data coming", "Map coming" and the search tag
shipped in #71. "Magisters Terrace" is shown as MDT writes it, without the apostrophe Blizzard's
posts use, like every dungeon name; #64's step 2 checks the release's names.

## 7. Tests

Every new behaviour gets a test watched failing first.

- **The parser's additions** are tested through the committed generated data, the production path:
  every mob's crowd control is one `CC_ORDER` knows, in its order (The Underrot's `Control Undead`
  and Uldaman's `Scare Beast` break it today); every POI type is one `POI_TYPES` knows,
  `genericAssignablePOI` (#55) aside; and Iron Docks' three stars carry spell 167299. Each is
  watched failing after a real extraction with the old parser, then passing after the change and
  a second extraction. No new `.lua` fixture is committed.
- **Pure functions:** the extraction log's choice for an empty dungeon, per status; and the report's
  name and warning when only the preview moved, when both moved and when neither did.
- **Components** (jsdom, on the real dungeons):
  - `PoiLayer` and `PoiTooltip` draw each row of the table above;
  - the footer cites one version without a preview and both with one, in English and in French;
  - `mdtRelease.preview.version` equals the `mdtVersion` of the preview's dungeons.
- **The six tests the data breaks** are adapted in the commit that brings the data, so every commit
  keeps the suite green:
  - the two Home eyebrow tests assert the menu, closed on "Midnight · Season 2";
  - `data.test.ts:31` still requires forces of every current-season dungeon, and lets a preview
    dungeon be empty;
  - the three `search.test.ts` pins take their dungeon from the current season instead of the last
    row of `dungeonList`.
- **End-to-end**, a new `e2e/seasons.spec.ts`, watched failing before the data lands:
  1. on the home page, pick Season 3: the address becomes `?season=midnight-3`, the note shows, and
     there are eight cards;
  2. open Thraegar's Stand: the banner cites `6.4.0-alpha1`, the overview shows the no-mobs
     sentence, and "←" returns to `?season=midnight-3`.

## 8. Documentation

- `README.md`: Season 3 as a preview, and how a preview is refreshed.
- `mdt-update` skill:
  - a "Refreshing a preview" procedure: pull the clone, `npm run data` with `MDT_PREVIEW_PATH`,
    `npm run mdt:report`, commit, deploy;
  - step 3's 100% force coverage applies to the current season, where a preview dungeon may read
    `no mobs yet`.
- `mdt-pipeline` skill: the new POI types, `POI_SPELLS`, and `mdt.json`'s `preview` field.
- `testing` skill: the end-to-end section names every spec, which it no longer did (it listed four
  of seven), and states that the preview is now proved on real data.

## 9. Delivery

- One branch, `season-3-preview`, executed task by task with subagent-driven development, then
  checked in the browser in English and French.
- The commits come in this order:
  1. the report, log and `mdt.json` changes, test first;
  2. the parser and the extraction, with the report: the parser's tests read the extracted data,
     so it lands with it;
  3. the scaffolded files;
  4. the app;
  5. the documentation.
- The pull request says `Part of #64`, not `Closes`. After the merge, the deployment is run by hand
  as always, and #64's step-1 items are ticked.
- **Refreshing later**, when `ptr-12.2` moves: pull the clone, re-run the chain, commit, deploy.
  The procedure lives in the `mdt-update` skill.

## Out of scope

- The bundle's size: #69.
- `genericAssignablePOI`: #55. Blizzard's map art for The Underrot, Iron Docks and The Stonecore:
  #58. Floors: #19.
- Writing the cards, the Season 3 timers (`scripts/content-stub.mjs`), the dungeon names and
  `FORCE=1 npm run fetch:assets` once 12.2 is live: #64's step 2.
- MDT's unlock conditions on a graveyard or a shortcut. The reason given here, that they exist in
  English only, was wrong: see "Rejected" above.
