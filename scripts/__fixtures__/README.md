# MDT source fixture

`AltarOfFangs.lua` is one of Mythic Dungeon Tools' dungeon files, committed **verbatim**.

> **Licence.** This file is not ours. It comes from
> [Mythic Dungeon Tools](https://github.com/Nnoggie/MythicDungeonTools) and is under
> **GPL-2.0**, like the rest of that addon — which is why keystone-codex is GPL-2.0 too.
> See [NOTICE.md](../../NOTICE.md). Do not edit it: it is only useful unmodified.

## Why it is here

The extraction chain reads the local WoW install. CI has none, and a contributor may not have
one either — yet a regression in the parser corrupts mobs, packs and forces silently, without
failing a single build. So the parsing lives in `mdt-dungeon.mjs`, apart from the file reading,
and is exercised against this fixture instead of against whatever happens to be installed.

## Why the whole file, untouched

Trimming it to "just a few mobs" would mean transforming it, and the interesting cases are
exactly the ones a trim would remove: clone indices with holes in them, patrol paths, locale
lookups (`L["…"]`), string concatenation in `customTextures`, and mobs immune to every crowd
control. The file is 34 KB — smaller than several source files in this repository.

Unlike `src/lib/mdt/__fixtures__/real-export.txt`, nothing is anonymised: this is public data
from an open-source addon, with no player name in it.

## Refreshing it

Copy the file over from a WoW install after an MDT update:

```
cp "<MDT_PATH>/Midnight/AltarOfFangs.lua" scripts/__fixtures__/
```

Then run `npm test`. The tests assert real values read from this dungeon — 21 mobs, 157
clones, 46 packs, 817 required forces — so a patch that changes the dungeon will fail them.
That is the point: the failure tells you the pool moved, and you update the numbers
deliberately rather than discovering the drift months later in the app.

## MythicDungeonTools.toc

The addon's own `.toc`, copied verbatim from a 6.2.2 install. It is the input
`parseTocVersion` claims to read, and the version line's exact spelling — `## Version:`, double
hash, one space — is the whole subject of that parser. A hand-written stand-in would assert our
guess about a file format instead of testing it.

## altar-of-fangs.with-affix.json / .without-affix.json

Two real versions of one generated dungeon, taken from both sides of commit `e520646`, which
dropped the seasonal affix from the extraction. Eleven mobs lose spell `1221063` between them.

Both sides are output of the real pipeline, and the change they carry is exactly the case the
report exists for: a spell leaving a mob takes the card's note off the site with it. A
hand-written pair would encode our own idea of what an MDT update does to a dungeon, which is the
one thing a differ must not be tested against.

## TheBlindingVale-6.2.2.lua / TheBlindingVale-6.2.3.lua

Two real, consecutive versions of one MDT dungeon file — not a generated JSON pair like the
one above, the addon's own `.lua` this time, parsed through `parseDungeon` in each test.

- `TheBlindingVale-6.2.2.lua` comes from the `6.2.2` tag of
  [Mythic Dungeon Tools](https://github.com/Nnoggie/MythicDungeonTools).
- `TheBlindingVale-6.2.3.lua` was copied from a local WoW install running the addon's `6.2.3`
  release, the version that followed it.

Between these two, seven of the eight season dungeons are byte-identical (checked by hand, with
line endings normalised); The Blinding Vale is the one that changed. What was found by hand
before this pair existed was clone `x`/`y` jitter from MDT recapturing positions on the newer
version (which `diffDungeon` must stay blind to, same as every other pair here) and enemy
`scale`, which is why `scale` was added to the per-mob comparison. Parsing the pair through
`diffDungeon` turned up a third change nobody had gone looking for: six bosses' `count` (their
force contribution) dropped from 30 to 0. That is the fixture earning its keep — a hand-built
scenario tests only the case someone already thought of; a real pair can surface one nobody did.

## ThraegarsStand.lua

Thraegar's Stand as MDT's `ptr-12.2` branch carries it, committed **verbatim** — GPL-2.0 like
`AltarOfFangs.lua` above. It is the state MDT's development branch ships a dungeon in before
populating it: an index and a name, no map, no forces, an empty enemy list. A preview season
carries dungeons in exactly that state, and the extraction has to write them rather than stop on
them. A hand-written empty file would be our guess at that shape.

It was fetched with:

```
gh api "repos/Nnoggie/MythicDungeonTools/contents/Midnight/ThraegarsStand.lua?ref=ptr-12.2" -H "Accept: application/vnd.github.raw"
```

Do not refresh it when the branch fills the dungeon in: its whole value is being empty. The
populated file belongs to Season 3's own data, not here.

## Locales/enUS.lua / Locales/frFR.lua

MDT's own English and French locale files, copied from a local WoW install running the addon's
`6.3.35` release — GPL-2.0 like the rest of the addon. Their content is untouched; only their line
endings differ, since the addon ships them with CRLF and `.gitattributes` stores every text file
with LF. That is why `lua-table.test.mjs` also reads one with its CRLF put back.

They feed `parseKeyedAssignments` (`lua-table.mjs`) and `readMdtStrings` (`mdt-dungeon.mjs`), which
give a map point that names itself — "Snitch %d Interrogated" — its words in each language. Whole
files, for the same reason as `AltarOfFangs.lua`: the French one opens on a locale guard and two
`local` lines, and both hold escaped quotes and line breaks — exactly what a sample of the lines we
needed would have left out.

To refresh them after an MDT update:

```
cp "<MDT_PATH>/Locales/enUS.lua" "<MDT_PATH>/Locales/frFR.lua" scripts/__fixtures__/Locales/
```

The tests assert real strings read from them — `Mouchard %d interrogé`, `Buisson à baies` — so a
translation MDT changes fails them, and you update the expectation deliberately.

## PresetTextSpells.lua / PresetTextIcons.lua

The two files of MDT behind the icon tags of its text objects, `{spell:2825}` or `{Mage}`, copied from
a local WoW install running the addon's `6.3.37` release — GPL-2.0 like the rest of the addon. Their
content is untouched, and their line endings are normalised to LF as those of `Locales/` are.

They feed `readPickerSpells` and `readClassNames` (`text-icons.mjs`): the spells MDT's icon picker
offers, and the class names a tag can carry. Whole files, because each function finds its table by the
line that opens it. The class names stand inside six hundred lines of code, and the spells under a
first table and between comments: that is what a sample of the rows we needed would have left out.

To refresh them after an MDT update:

```
cp "<MDT_PATH>/Modules/PresetTextSpells.lua" "<MDT_PATH>/Modules/PresetTextIcons.lua" scripts/__fixtures__/
```

Then run `npm run fetch:text-icons` and commit what it writes. `text-icons.test.mjs` asserts 214 spells
and 13 classes, so a list MDT changes fails it, and you update the number deliberately. It also checks
the committed `src/data/generated/text-icons.json` against these two files, so a spell MDT added fails
it until the table holds that spell.
