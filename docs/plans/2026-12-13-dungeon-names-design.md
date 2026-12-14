# Dungeon names in the reader's language — design

Issue #61. Validated with Damien on 2026-12-13 (option A below).

## The gap

A French reader sees mob names, spell names and named map points in French, but every dungeon name
stays English: on the home cards, in the dungeon header, in the search rows, on `/tips`, and in the
"this route is for another dungeon" message.

## Where the names come from

Every MDT dungeon file names itself through a key into MDT's string table, on its fifth line:

```lua
MDT.dungeonList[dungeonIndex] = L["DenOfNalorakk"]
```

That is the name MDT's own dungeon menu shows in game. MDT translates it in `Locales/<client>.lua`,
which `readMdtStrings` (#75) already reads from the season's own source — `MDT_PATH` for the
current season, `MDT_PREVIEW_PATH` for the preview — for every `client` in `WOWHEAD_LOCALES`.

Measured on 2026-12-13, all sixteen dungeons have their key in both sources:

| Season | File | Key | `en` | `fr` |
| --- | --- | --- | --- | --- |
| 2 | AltarOfFangs | `AltarOfFangs` | Altar of Fangs | Autel des crochets |
| 2 | MurderRow | `MurderRow` | Murder Row | Allée du meurtre |
| 2 | DenOfNalorakk | `DenOfNalorakk` | Den of Nalorakk | Antre de Nalorakk |
| 2 | TheBlindingVale | `TheBlindingVale` | The Blinding Vale | Le val Aveuglant |
| 2 | VoidscarArena | `VoidscarArena` | Voidscar Arena | Arène de la Cicatrice du Vide |
| 2 | KingsRest | `Kings' Rest` | Kings' Rest | Repos des rois |
| 2 | TempleOfSethraliss | `Temple of Sethraliss` | Temple of Sethraliss | Temple de Sephraliss |
| 2 | RubyLifePools | `RubyLifePools` | Ruby Life Pools | Bassins de l'Essence rubis |
| 3 | ThraegarsStand | `ThraegarsStand` | Thraegar's Stand | Thraegar's Stand |
| 3 | MagistersTerrace | `MagistersTerrace` | Magisters' Terrace | Terrasse des Magistères |
| 3 | MaisaraCaverns | `MaisaraCaverns` | Maisara Caverns | Cavernes de Maisara |
| 3 | TheUnderrot | `TheUnderrot` | The Underrot | Tréfonds Putrides |
| 3 | IronDocks | `IronDocks` | Iron Docks | Quais de Fer |
| 3 | SanguineDepths | `SanguineDepths` | Sanguine Depths | Profondeurs Sanguines |
| 3 | TheStonecore | `TheStonecore` | The Stonecore | Le Cœur-de-Pierre |
| 3 | UldamanLegacyOfTyr | `UldamanLegacyOfTyr` | Uldaman: Legacy of Tyr | Uldaman : l’héritage de Tyr |

Three things the table shows:

- **Two English names change.** MDT's string table says "Kings' Rest" and "Magisters' Terrace", the
  names the game client shows; `mapInfo.englishName` says "King's Rest" and "Magisters Terrace".
  The displayed name, in every language, comes from the string table. `englishName` stays what it
  is today — the dungeon's identity: its slug, `_dungeon.md`'s `name: # auto`, `mdt-diff`, the
  extraction's log lines.
- **Thraegar's Stand stays English in French**: `ptr-12.2`'s `frFR.lua` holds it untranslated.
- **"Temple de Sephraliss"** is what MDT's French file says; other French sources write
  "Sethraliss". No game term is translated by hand, so the codex shows MDT's, and a typo is
  reported to MDT rather than patched here.

## Decision: where the English name stays visible (option A)

In French the dungeon is named in French everywhere. The **dungeon header** also shows the English
name, as a muted line beside the title, marked `lang="en"`, and only when it differs from the
reader's. Guides and groups speak English, and the dungeon's own page is where a reader holds a
guide against the codex; the home grid, the search rows and `/tips` stay in the reader's language
alone.

## Search

The palette matches mob names and spell names; a dungeon's name is only a label on each row. The
issue's "search matches both names" therefore has nothing to apply to: the label is shown in the
reader's language, which costs nothing since the index is already built once per language. Finding
a dungeon by its name would be a new kind of result, and is left out.

## Data

The house shape for words that change with the language — spells, creatures, named map points:

```json
"text": { "en": { "name": "Kings' Rest" }, "fr": { "name": "Repos des rois" } }
```

- `parseDungeon` writes it beside `englishName` in each `<slug>.json` when given MDT's strings.
  A key no string table holds is reported and falls back to `englishName`; a parse with no strings
  writes no `text`, as for map points.
- `summaryRow` copies it into each row of `dungeons.json`, which sits in the main chunk (about one
  kilobyte more). A dungeon file without it — an archived season's, frozen before this change —
  makes a row without it.
- `text` is optional in `Dungeon` and `DungeonSummary`, since archived files will not have it.
- One reader, `dungeonName(slug, locale)` in `src/lib/data.ts`, falls back from the reader's
  language to English, then to `englishName`, then to the slug. Every view goes through it.

## Where the name shows

| Place | Today | After |
| --- | --- | --- |
| Home card (`DungeonGrid`) | `summary.englishName` | `dungeonName(slug, locale)` |
| Header `h1` (`DungeonHeader`) | `lookup.dungeon.englishName` | `dungeonName(slug, locale)`, English beside it when it differs |
| Search row | `summary.englishName`, baked into the index | `dungeonName(slug, locale)`, baked into each language's index |
| `/tips` headings (`getSeasonTips`) | `englishName` | `dungeonName(slug, locale)` |
| Wrong-dungeon import message | `englishName`, chosen in `useRouteDoc` | `useRouteDoc` throws the slug; `RoutePanel`, which knows the locale, names it |

## What does not move

Slugs, URLs, `content/` folders, `localStorage` keys, `englishName` and `_dungeon.md`'s
`name: # auto`. Nothing about a dungeon's name reaches an MDT string.

## Out of scope

- Matching a dungeon by its name in search.
- Reporting a renamed dungeon in `mdt:report`: `META_FIELDS` compares `englishName` only.
- MDT's `shortName` (`L["DenOfNalorakkShortName"]`, "NALO"): nothing shows it.
