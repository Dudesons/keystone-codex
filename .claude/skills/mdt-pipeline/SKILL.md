---
name: mdt-pipeline
description: How keystone-codex reads Mythic Dungeon Tools — extracting the .lua files into versioned JSON, and the share-string codec (CBOR + raw deflate). Read before touching src/lib/mdt/, scripts/, src/data/generated/ or the real-export fixture.
---

# MDT pipeline

Two distinct bridges connect keystone-codex to Mythic Dungeon Tools. Do not confuse them:
they run at different times and are held to different constraints.

| | Extraction | String codec |
| --- | --- | --- |
| When | Offline, on demand (`npm run data`) | At runtime, in the browser |
| Input | `MythicDungeonTools/<Expansion>/*.lua` | A `!~MDT2~…` string pasted by the user |
| Output | `src/data/generated/*.json`, `public/maps/` | An in-memory Lua table, then a route |
| Code | `scripts/*.mjs` | `src/lib/mdt/` |
| Hard constraint | The app **never** reads the WoW install at runtime | **Byte-for-byte** fidelity with the game's serializer |

---

## 1. Extraction (`scripts/`, `npm run data`)

`npm run data` chains five scripts, in this order and for a reason:

| Script | Input → output |
| --- | --- |
| `extract` — [extract-mdt.mjs](../../../scripts/extract-mdt.mjs) | `Midnight/*.lua` → `src/data/generated/*.json` (mobs, clones, packs, forces, spells) |
| `build:maps` — [build-maps.mjs](../../../scripts/build-maps.mjs) | 150 PNG tiles (15×10 of 128 px) → one 1920×1280 WebP per dungeon. The home cards' 640 px images are not its output: the site build derives them from the committed maps (`src/build/mapCards.ts`) |
| `fetch:assets` — [fetch-assets.mjs](../../../scripts/fetch-assets.mjs) | Spell IDs from the extraction → names, icons, descriptions (Wowhead), per locale, from its test realm pages for what the live game lacks; mob portraits. Where Wowhead has no portrait, `readBaseBundle` (`src/build/bundles.ts`) drops the mob's `displayId`, and every view draws a mob without one |
| `fetch:text-icons` — [fetch-text-icons.mjs](../../../scripts/fetch-text-icons.mjs) | MDT's text-tag lists (`Modules/PresetTextSpells.lua`, the class names of `Modules/PresetTextIcons.lua`) → `text-icons.json`, the icon and the name per language of each spell, class and specialization, and the images they lack in `public/icons/` (Wowhead) |
| `scaffold` — [scaffold-content.mjs](../../../scripts/scaffold-content.mjs) | The mob list → missing `content/<dungeon>/*.md` entries |

`fetch:assets` and `scaffold` consume what `extract` produced. Re-running them alone after
changing the extraction is legitimate; the reverse is not.

`fetch:text-icons` consumes nothing `extract` wrote. It reads the installed MDT itself, from
`MDT_PATH`, since the picker's spells and the class names are not in the dungeon files, so it can
run alone. It fetches only what its table lacks, or lacks a language of, unless `FORCE=1`; it writes
the table once everything was fetched, and never drops an entry, since a spell MDT takes out of its
picker still stands in older routes. A class's specializations are read from the *Specs* list of its
Wowhead page, and the script stops if MDT's class name or a language's specializations disagree with it.
The pure parts live in [text-icons.mjs](../../../scripts/text-icons.mjs), tested against
`scripts/__fixtures__/PresetTextSpells.lua` and `PresetTextIcons.lua` (MDT's two files, verbatim) and
the class page lines captured in `scripts/__fixtures__/wowhead/`.

The app never ships `spells.json` or `npcs.json` whole. The `codexData` plugin (`src/build/`) hands each dungeon the labels of its own spells (the `collectSpellIds` rule) and creatures; a label no dungeon lists stays in the file, as `mergeLabels` intends, and ships nowhere.

**One npc id can stand behind several of a dungeon's `enemies`.** MDT lists a mob again when its units
differ: The Stonecore's Millhouse Manastorm is there three times, each entry with its name, forces,
spells and pack. `src/lib/npcs.ts` groups them, for the app and the scripts alike. What a unit on the
map is worth or casts is its own entry's (`enemyByIdx`); what stands for the creature — its one card,
a search hit, a briefing row — is `mobsByNpc`, which holds the spells of every entry
(`enemyById`). Never key a mob by its npc id where its spells or its forces matter.

### Configuration: [scripts/config.mjs](../../../scripts/config.mjs)

The **only** file to edit when changing season or machine.

- `MDT_PATH` — the addon root, overridable by environment variable. Defaults to
  `D:\jeux\World of Warcraft\_retail_\Interface\AddOns\MythicDungeonTools`.
- `SEASONS` — every season the codex carries, oldest first: an id, the expansion's English name,
  a number, MDT's folder for it, and its `.lua` file names. **Everything else** — dungeon index,
  total forces, `mapID` — is read from those files; nothing else is hardcoded.
- `CURRENT_SEASON` — the season the app leads with, read from the installed MDT (`MDT_PATH`); the
  `MDT_EXPANSION` environment variable overrides its folder. A season neither current nor the
  preview is archived: `extract` rebuilds it into `dungeons.json` and `seasons.json` from its committed
  `<slug>.json` (the logic lives in `season-index.mjs`, tested), `build:maps`, `scaffold` and
  `mdt:report` skip it, and only `fetch:assets` still covers it: it reads every dungeon listed
  in `dungeons.json`, so a `FORCE=1` pass refreshes an archived dungeon's labels, icons and
  portraits along with the current ones. `mergeLabels` (`label-cache.mjs`) never drops an entry,
  so an archived dungeon's spells and creatures stay in `spells.json` and `npcs.json`.
  An archived dungeon's `<slug>.json` keeps the shape the parser wrote at the time, since it is
  never re-extracted. A field the extraction adds later must therefore be optional in the app's
  types (`src/lib/types.ts`): archived files will not have it, and the JSON is cast rather than
  validated, so `npm run typecheck` will not catch the gap.
- `PREVIEW_SEASON` — the next season, published before it goes live, or `null`. It is read from
  `MDT_PREVIEW_PATH`, a checkout of MDT's development branch, and never from the installed addon;
  its own `mdtFolder` applies, never `MDT_EXPANSION`. `seasonSources` (`season-index.mjs`, tested)
  decides which source each season's data is read from, and `seasonTileRoots` (`map-cache.mjs`,
  tested) where its tiles are; a file the current season also lists is read once,
  from `MDT_PATH`. `build:maps`, `scaffold` and `mdt:report` cover the preview along with the
  current season (`extractedRows`), so cards can be written while it is a preview. A preview
  tolerates three gaps the current season does not:
  - **No `MDT_PREVIEW_PATH`:** `extract` rebuilds the preview from its committed `<slug>.json`
    with a warning, and `build:maps` carries its digests forward. With no committed file either,
    `extract` stops on an error naming `MDT_PREVIEW_PATH`.
  - **No mobs:** a dungeon the branch lists before populating it — Thraegar's Stand on
    `ptr-12.2`, kept as the `ThraegarsStand.lua` fixture — is written with an empty `enemies`,
    and its `extract` line reads `no mobs yet` instead of a force coverage. The app shows "Data
    coming" on its card and, on its overview and in its codex, the sentence of `dungeon.noMobs`
    ("MDT’s development version has no mobs for this dungeon yet.").
  - **No tiles:** a `textureFolder` of `null`, or a folder the checkout lacks, makes `build:maps`
    skip the dungeon with a warning (`missingTiles` in `map-cache.mjs`, tested), and the app
    shows "Map coming" without asking for an image: the site build lists the committed maps.
    For the current season, missing tiles stay an error.
  - **Its own MDT version:** `extract` writes `src/data/generated/mdt.json` with `version`, the
    current season's MDT, which the footer cites first, and, while a preview is declared,
    `preview.version`, read from the preview's own dungeon files (`previewRelease`,
    `season-index.mjs`, tested) so that a run without `MDT_PREVIEW_PATH` keeps it. The footer
    cites both, and `mdt:report` compares both: a refresh of the preview alone is named
    `<date>-preview-<from>-to-<to>.md` (`reportFileName`, `mdt-report-md.mjs`, tested).
- `CC_ORDER` (`mdt-dungeon.mjs`) — the crowd-control names MDT lists in `characteristics`, in
  display order; a name MDT sets that is missing from it is kept, after the known ones, with a
  warning to add it. **Insert-only:** a name can be added anywhere, but the names already there
  must keep their relative order. The "committed data" test in `mdt-dungeon.test.mjs` checks every
  season's generated file, archived ones included, and an archived season is never re-extracted,
  so a reordering fails it on a frozen season's data.
- `MDT_GEOMETRY` — MDT's coordinate space (840×560, from `MainFrame.lua`) and the tile grid.
  If a map renders offset, the cause is here, not in the React component.
- `WOWHEAD_LOCALES` — the languages spell and creature labels are fetched in, and the game
  client's locale of each (`client`), which names the MDT locale file a dungeon's name and a named
  map point's words are read from. See the `i18n` skill before adding one: the Wowhead locale codes were established
  by probing, not by documentation.

### The sparse-index trap

**MDT's mob and clone indices have holes, and must keep them.** Deleting a mob in MDT leaves
a gap (`clones = { [8] = …, [13] = … }`), and those indices are exactly what routes
reference. Renumbering them would silently break every existing route, imported or saved.

`intEntries()` in `extract-mdt.mjs` sorts without ever compacting. If you add a pass that
iterates over mobs, iterate over keys, not over array positions.

The map-tile arithmetic lives in [tile-layout.mjs](../../../scripts/tile-layout.mjs), split
out of `build-maps.mjs` so it can be tested without a WoW install — the same reasoning: a
one-index slip offsets an entire map without failing a build.

### Writing extraction code

The hand-rolled Lua parser is [lua-table.mjs](../../../scripts/lua-table.mjs):
`parseAssignment`, then `toPlain`. Values coming from `L["X"]` arrive wrapped in a `LuaExpr`
carrying their literal — `unwrap()` unfolds them. Do not pull in a third-party Lua parser
without discussing it: the existing file is calibrated on what MDT actually writes.

`readDungeonSource()` throws an explicit error when a `.lua` file is missing, with the full
path and a reminder of the environment variables. Keep that level of diagnostic: this script
runs on someone's machine without the code in front of them.

### Dungeon names

A dungeon file names itself through a key into MDT's string table, the one MDT's own dungeon menu
shows: `MDT.dungeonList[dungeonIndex] = L["DenOfNalorakk"]`. `parseDungeon` reads that key and, from
the strings `readMdtStrings` gives it (see Map points below), writes the dungeon's name in every
language as `text.<lang>.name`, beside `englishName`; `summaryRow` copies it into `dungeons.json`. A
key no locale file holds costs a warning, and the dungeon keeps `englishName` in every language.

`englishName` (`mapInfo.englishName`) stays the dungeon's identity: its slug, the `name: # auto`
of `_dungeon.md`, `mdt-diff`'s comparison and the extraction's log lines. It can differ from the
string table's English — "King's Rest" against "Kings' Rest", "Magisters Terrace" against
"Magisters' Terrace" — and the app shows the string table's. An archived dungeon's file frozen
before names were extracted has no `text`; the field is optional, and the app falls back to
`englishName`.

### Map points

`normalisePois` keeps every POI as MDT wrote it, flattened by floor. `POI_TYPES` lists the types
the codex knows — `genericItem`, `dungeonEntrance`, `graveyard`, `tuSkip`, `ironDocksIronStar`,
`mapLink`, `genericAssignablePOI` — and an unfamiliar one is kept and warned about, never dropped.
Which of them the map draws is the app's call, in `src/components/map/PoiLayer.tsx`: an item with
its spell's icon, a landmark (entrance, graveyard, shortcut) with a glyph and an interface word, a
point that names itself with `◆` and its own name, and `mapLink`, MDT's door to another floor,
not at all, since the codex flattens floors (#19).

**A point can name itself rather than a spell.** Most `genericAssignablePOI` carry an
`info.spellId` and draw as items, but Murder Row's snitches, Den of Nalorakk's offerings and
Maisara Caverns' prisoners carry `info.name` (and sometimes `info.description`) instead, with an
`atlas` or a `texture` file id the site cannot draw. Those strings are keys into MDT's own string
table, not English to show as is: MDT translates them in `Locales/<client>.lua`. `readMdtStrings`
reads those files from the same source as the season's dungeons — `MDT_PATH` or
`MDT_PREVIEW_PATH` — for each `client` in `WOWHEAD_LOCALES`, laying each language over `enUS.lua`
as MDT does in game, and `normalisePois` writes the words as `info.text.<lang>`. A key no locale
file holds is kept as written, with a warning. Two rules come from MDT's tooltip
(`Modules/Pointsofinterest.lua`), not from us: a description's `%s` is a line break, turned into
one at extraction; and a point's `index` replaces the `%d` of its name, or follows a name without
one — a spell's name included. That last one waits for the app, which alone knows the spell's
name in the reader's language.

`POI_SPELLS` gives a type the spell MDT names only in its own code: `ironDocksIronStar` is spell
167299, from `MDTTooltip:SetSpellByID(167299)` in MDT's `Modules/Pointsofinterest.lua`. The
extraction writes it as the POI's `info.spellId`, so `collectSpellIds` fetches its label and the
map draws it like an item. Take a new entry's id from MDT's code, never from a guess.

**A graveyard or a shortcut can say what unlocks it.** MDT's tooltip puts that condition under the
point's title, read from its string table like a point's own name. A graveyard holds the key in
`graveyardDescription` — "Unlocks after defeating Grimrail Enforcers" in Iron Docks — and one left
empty, as in Uldaman, shows nothing. A shortcut's note is named only in MDT's code: `POI_NOTES`
gives `tuSkip` the key `underrotSkipNote`, from `string.format(L["underrotSkipNote"], "\n")`. That
note opens on a title line of its own, "Shortcut%s…", which the map already says with an interface
word, so the extraction keeps only what follows it. Either way the condition is written as
`info.text.<lang>.description`, and `PoiTooltip` shows it under the landmark's title. Take a new
`POI_NOTES` entry from MDT's code, as for `POI_SPELLS`. These strings can be newer than the
installed release — Iron Docks' is on `ptr-12.2` only — which is why the locale files are read from
the season's own source.

---

## 2. The string codec (`src/lib/mdt/`)

### Two formats read, one written

[string.ts](../../../src/lib/mdt/string.ts) reads both formats from `Transmission.lua`:

- **MDT2** (current): `!~MDT2~` + standard Base64 + deflate + CBOR;
- **legacy**: `!` + LibDeflate's 6-bit encoding + deflate + AceSerializer rev 1.

Legacy stays read-only and will remain so: many routes published on Wago are still in that
format. We **always** write MDT2, which is what the game produces today.

A string can also be MDT's **multi-route wrapper**, `{ routeBatch = 1, routes = { … } }`, which its
*Multiple Routes* export writes for two routes or more (`Modules/RouteBatch.lua:146-154`).
[routeBatch.ts](../../../src/lib/mdt/routeBatch.ts)'s `decodeRoutes` reads both shapes and gives
each route of a batch a string of its own, re-encoded (a single route keeps the string given);
`real-export-batch.txt` proves each one's CBOR is the slice MDT wrote. `encodeRoutes` writes it too, for the route panel's *Copy several…*: one route re-written as MDT2
from its stored table (MDT refuses any other format, `Modules/Transmission.lua:20-23`, and a string
stored verbatim from an import may be legacy), two or more wrapped around the tables their stored
strings carry, with nothing added. `routeBatch.test.ts` proves the
wrapper against `real-export-batch.txt`: the CBOR matches byte for byte.

An export leaves under a **`uid`**, which MDT looks for at an import to offer *Overwrite* rather than
add a second route (`Modules/Presets.lua:402-522`). As in MDT, the route gets it at its first export and
keeps it. The route on screen gets it through the shared document (`RouteActions.ensureUid` in
[useRouteDoc.ts](../../../src/lib/mdt/useRouteDoc.ts)), which is saved over the stored string at every
edit; any other gets it in its stored string (`withStoredUid` in
[routeStore.ts](../../../src/lib/mdt/routeStore.ts)). `routeToLua` and `encodeRoutes` only write the one
they are given. A guest whose document may not be the room's route yet exports without one, since one
written there could win over the one the room's route already left under. We add no author and no
`addonVersion`: the codex knows no character to name, and MDT's import needs neither.

### Three quirks of the game's serializer

Found through a real export, fixed, and not to be "simplified" away:

1. **Strings are CBOR major 2, not major 3.** Lua only has byte strings, so
   `C_EncodingUtil.SerializeCBOR` emits *byte strings*. A decoder assuming major 3 hands back
   a `Uint8Array` where a table key was expected.
2. **Raw deflate**, with no zlib header — `Enum.CompressionMethod.Deflate` writes none.
   `inflateAuto()` tries raw first and falls back to zlib, and `DecodedMdt.deflate` records
   which variant was seen so the string can be re-encoded identically.
3. **An empty table serializes as an empty array (`0x80`)**, not an empty map (`0xa0`).

### The array/map rule in [cbor.ts](../../../src/lib/mdt/cbor.ts)

A Lua table is a `Map` whose integer keys stay **1-based**, exactly as in Lua. A CBOR array
decodes to `Map {1:…, 2:…}` and re-encodes as an array **if and only if** its keys are a
contiguous `1..n`. That is the exact inverse, and it is what makes the round trip stable. The
CBOR layer is hand-written rather than taken off the shelf precisely to keep that control —
do not replace this module with a library.

### Never lose what we cannot edit

An MDT preset carries drawings, notes, rift offsets, assignments. We know how to edit
`value.pulls`, `objects`, `value.enemyAssignments` (MDT's raid target markers) and `difficulty`
(the key level).
[route.ts](../../../src/lib/mdt/route.ts) therefore keeps the original Lua table in
`Route.source`, and `routeToLua()` starts from that table: re-exporting an imported route hands
back everything we never learned to edit, byte for byte.

`objects` is the one key that is rebuilt rather than copied, because deleting a drawing means it
must stop being exported. The promise there is narrower and is held by the same principle: an
entry whose object is unchanged, or that we could not read, is re-emitted verbatim; an entry we
could read and that no object claims is a deletion; only an edited entry passes through the
encoder. Even then, an edited note is written over a copy of its own entry: only its position,
sublevel and text change. A text object therefore keeps `tx` and its style in `d[6..10]`
(`Modules/PresetText.lua:45-50`), as MDT's own move keeps them (`:1493`). The model reads that
style as `MdtNote.style`, for the map to draw, and never writes it. A text emptied here is left out
of the export, because MDT's editor deletes one the same way (`:457-481`). A stroke is rebuilt
whole: MDT writes no stroke field the model does not hold. That includes its gaps. MDT's eraser takes
one segment, four numbers, out of `l` (`Modules/PresetObjects.lua:437-446`), so a segment that does not
start where the one before it ended starts a new piece. `MdtStroke.breaks` keeps where each piece
starts, `strokePieces` gives the pieces to the map and to the encoder, and neither puts a segment between
two of them. See the
[object editing design](../../../docs/plans/2026-08-18-mdt-object-editing-design.md) for why a
whole-model rebuild is not an option.

`value.enemyAssignments` is patched rather than rebuilt. `markersToLua` (`markers.ts`) compares the
route's markers with what `luaToMarkers` read out of the source and changes only the clones that
differ, on copies. With no difference it hands back the source's own value. A changed table is
re-sorted, integer keys ascending, because the CBOR layer writes a table as an array only when its
keys run 1..n in that order, which is how MDT writes a Lua sequence. See
[the raid markers design](../../../docs/plans/2026-12-14-raid-markers-design.md).

**Any change to the route model must preserve that property.** If you add a field, write it
into the copy of the source table; do not rebuild the table from scratch.

That is also why `localStorage` stores the route **encoded as an MDT string** rather than as
bespoke JSON: the format already carries everything.

---

## 3. Tests (`npm test`)

[codec.test.ts](../../../src/lib/mdt/codec.test.ts) validates along two axes:

- the vectors from **RFC 8949 appendix A** — CBOR conformance;
- a **route actually exported from the game**, `__fixtures__/real-export.txt` — in-game
  compatibility. It is the only thing proving a string produced here will be accepted by WoW;
- a **batch actually exported from the game**, `__fixtures__/real-export-batch.txt` — MDT's
  multi-route wrapper, read by [routeBatch.test.ts](../../../src/lib/mdt/routeBatch.test.ts) and
  written back by `encodeRoutes` to the same bytes;
- **text objects actually exported from the game**, `__fixtures__/real-export-text.txt` —
  MDT's `tx` notes and their style, read by `codec.test.ts`, `objects.test.ts`,
  `useRouteDoc.test.tsx` and `e2e/text-objects.spec.ts`, which prove an edit made here keeps them;
- a **text holding the icon tags of MDT's own picker**, `__fixtures__/real-export-icons.txt`, read by
  `codec.test.ts`, `iconTags.test.ts` and `e2e/text-icons.spec.ts`.

The test compares the **decompressed CBOR**, not the final string: two correct deflate
implementations produce different streams for the same input, and the game decompresses both.
The invariant that matters is that the serialized bytes match.

### Do not make the test circular

The identifying strings in the fixture were anonymized **surgically** by
[patch-fixture-name.mjs](../../../scripts/patch-fixture-name.mjs): only the `text` field and,
where present, `createdBy.name` and `createdBy.realm` were rewritten — every route's, in a batch; every other byte
is the one the game emitted.

Decoding and re-encoding the whole fixture with our own encoder would compare our code to
itself and prove nothing. If you must touch the fixture, patch it in place.

Fixture tests are **skipped when the file is absent**, so the repository stays testable
without it. To refresh it after a game patch: export a route from MDT, replace the contents
of `real-export.txt`, re-anonymize. See
[__fixtures__/README.md](../../../src/lib/mdt/__fixtures__/README.md).

---

## Checklist before committing a pipeline change

1. `npm test` — green, fixture tests included (check they are not reported as *skipped*).
2. `npm run typecheck`.
3. If `src/data/generated/` or `public/maps/` changed: **commit the result**. CI runs no
   extraction script — there is no WoW on the runner — so the live site only moves when the
   generated files are versioned.
4. If the codec changed: re-import a real route in game before calling it done. The tests
   prove serialization, not acceptance by the client.
5. If the change came from an MDT update rather than from our own code: follow the `mdt-update`
   skill instead of this checklist. The order of operations matters there, and one step of it
   cannot be undone.
