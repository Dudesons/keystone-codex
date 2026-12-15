# MDT's inline icon tags drawn in text objects — design

**Goal:** a text object that holds `{skull}`, `{tank}`, `{Mage}`, `{spec:62}` or `{spell:2825}` shows
the icon in its line of text, as it does in game.

**Tracks:** Dudesons/keystone-codex#113. It extends
[the styled text design](2026-12-15-styled-text-objects-design.md) (#112), which left a tag as the
text it is written in.

## What MDT does

Read at `ptr-12.2`, in `Modules/PresetTextIcons.lua` unless another file is named. The installed
6.3.37 has the same tags and the same list of spells.

- **A tag** is a run of characters between braces that holds no brace (`:261`). The text editor never
  splits one that holds no pipe (`Modules/PresetText.lua:110-113`).
- **The rules** (`renderTag`, `:220-250`). The name before the first colon is read in lower case.

  | Tag | Draws |
  | --- | --- |
  | `{spell:ID}`, `{spell:ID:size}` | the spell's icon; the size is ignored. A question mark while the client has no icon for it, the tag itself when the spell does not exist |
  | `{icon:ID}` | a texture, by its game file id |
  | `{spec:ID}` | the specialization's icon |
  | `{tank}`, `{healer}`, `{dps}` | the role's icon |
  | `{rt1}`…`{rt8}`, `{star}`…`{skull}`, `{x}`, or the name in the client's language | a raid marker |
  | a class name, in English or in the client's language | the class's icon |
  | anything else | the tag, as written |

- **An id** is one to ten digits, above zero and at most 2147483647 (`parseId`, `:114-120`).
- **The size** is the font's: the markup is 12 units at text size 12, and the game scales both
  together (`Modules/PresetText.lua:13-15`). An icon stands in the middle of its line and turns with a
  rotated text (`placeIcons`, `:1655-1705`).
- **The crop.** Spell, class and spec icons are drawn 20 % larger than their square, which cuts off
  the border their art carries (`MythicDungeonTools_UI/Kit/Icon.lua`).
- **An icon counts as visible text,** since the tag is text (`hasVisibleText`,
  `Modules/PresetText.lua:167-172`).
- **The picker** inserts the 8 markers, the 3 roles, the 13 classes by their English name, every
  specialization, and the 214 spells of `Modules/PresetTextSpells.lua`. A number typed in its search
  box finds any other spell.

## Choices made with Damien

- **Every kind the picker offers is drawn.** That adds 205 images, 393 KB, to `public/icons/`. They
  are Blizzard's, and Wowhead's terms forbid automated downloads. The 663 icons already there stand
  on the same footing: the risk is not new, but this adds to it. Damien took it knowingly, over a
  version without the images.
- **The three role icons are drawn here,** as the raid markers were for #88. MDT takes its own from
  the game's interface art, which the repository does not hold.
- **A tag the site cannot draw stays as text,** where MDT shows a question mark for a spell: the id
  stays legible.
- **French names count for the markers and the classes,** the classes in the masculine only:
  Wowhead, our source for them, gives no feminine form. MDT's picker inserts the English name in
  every client.
- **The icons have their own script.** The installed MDT is 6.3.37 and the committed data 6.3.35, so
  extending `extract` would bring a whole re-extraction into this pull request.

## Decisions

### 1. A tag is a run of its own, and keeps its words

```ts
export interface TextRun {
  text: string      // what the run shows as text: for a tag, the tag as it is written
  color?: string
  tag?: string      // what stands between the braces, when the run is one tag
}
```

`parseTextRuns` splits a tag out, and knows nothing of which tags draw an icon. `text` keeps the
tag, so `hasVisibleText` needs no change and an undrawable tag needs no special case. Nothing else
in the document or the codec changes: the tag stays plain text in `d[5]`.

A tag holding a pipe is not split out. MDT renders such a tag in one case, a colour code inside
`{spell:…}` after its digits, which its own editor cannot write.

### 2. `readIconTag` ports MDT's rules, without any table

```ts
export type IconTag =
  | { kind: 'marker'; marker: RaidMarker }
  | { kind: 'role'; role: Role }          // 'tank' | 'healer' | 'dps'
  | { kind: 'spell' | 'spec'; id: number }
  | { kind: 'name'; name: string }        // a class, if the table knows it
```

It lives in `src/lib/mdt/iconTags.ts`, beside the codec, and answers `null` for `{icon:ID}` and for a
malformed id. A marker's French name is the interface's own (`marker.*` in `fr.ts`), which Damien
checked against the client for #88. English and French names count whatever language the reader
chose: a French leader's `{crâne}` is a skull for an English friend too.

### 3. The names and icons are a generated file, loaded when a text needs it

`src/data/generated/text-icons.json` holds, for each spell of the picker, each class and each
specialization, the name of its icon and its own name in every language:

```json
{
  "spells": { "2825": { "icon": "…", "text": { "en": { "name": "Bloodlust" }, "fr": { "name": "…" } } } },
  "classes": { "mage": { "icon": "classicon_mage", "text": { … } } },
  "specs": { "62": { "class": "mage", "icon": "…", "text": { … } } }
}
```

- **It is imported only once a text holds a tag that needs it:** 7.5 KB compressed, in a chunk of
  its own. Markers and roles never ask for it, and a page with no text does not either.
- **A spell of the open dungeon does not need it.** Its label is already loaded with the dungeon, and
  its icon is already in `public/icons/`.
- **While it loads, the icon's square stays empty,** so the text does not move when the icon
  arrives. If it cannot load, the tag shows as text. A text is readable without its icons, so this
  is not worth the page's *Reload* offer.

### 4. The sources, and none of them is a guess

`npm run fetch:text-icons` (`scripts/fetch-text-icons.mjs`) writes the file and downloads the images
it lacks. `npm run data` runs it after `fetch:assets`.

| What | Read from |
| --- | --- |
| which spells, which classes | the installed MDT: `Modules/PresetTextSpells.lua` and `ENGLISH_CLASS_NAMES` in `Modules/PresetTextIcons.lua` |
| a spell's icon and names | Wowhead's tooltip, as for every other spell |
| a class's icon | `classicon_<class>`, the file MDT itself names (`:13`, `:214-216`) |
| a class's names, its specializations, their icons and names | the class's page on Wowhead, whose *Specs* list links each specialization by its id |

- **The page's *Specs* list is the only part read.** Further down, a French page shows *Beast
  Mastery* with another icon.
- **MDT's English class name is checked against the page's,** and every language must list the same
  specializations. A disagreement stops the script.
- **An entry is never dropped.** A spell MDT takes out of its picker still stands in older routes.
- **Only what is missing is fetched,** unless `FORCE=1`. If anything fails, the table is not written.

### 5. An icon is a square of one `em`, with a name

`TextIcon` (`src/components/map/TextIcon.tsx`) draws one tag. It is an inline block of one `em` each
way, at the top of a line whose height is also one `em`: it fills its line, as in MDT, and follows
the font's size, the map's zoom, the alignment and the rotation with no code of its own.

- A marker is `MarkerGlyph`. A role is `RoleGlyph`, a new sibling: a blue shield, a green cross, a red
  sword, with the same dark outline.
- A game icon is a background image at 105 % of the square, centred, which shows what MDT shows. MDT's
  120 % is of the game's texture, 64 pixels wide, and Wowhead's images are the 56 in its middle:
  1.2 × 56 / 64 = 1.05. Measured on a capture of MDT beside the site: at 120 %, the site cut off 8 % of
  each side of the image where the game cuts off 3 to 4 %.
- It carries `role="img"` and a name: the marker's, the role's, the spell's, the class's, or the
  specialization's followed by its class, as MDT's picker names it.

The names of the three roles are interface words in both languages, as the markers' are: *Tank*,
*Healer*, *Damage*; *Tank*, *Soigneur*, *Dégâts*.

## Alternatives rejected

- **No images: markers, roles and the dungeon's own spells only.** It costs nothing, but leaves
  `{spell:2825}`, the first spell of MDT's picker, as text.
- **The smaller images Wowhead serves** (36 px instead of 56). They weigh 40 % less, but a text of
  size 12 spans 27 px at the map's first zoom and grows with it, and 44 of these spells already have
  their 56 px image in the repository.
- **The spells in `spells.json`.** That file carries descriptions and cast times for the cards. The
  build would then have to cut these three fields back out of it.
- **A question mark for an unknown spell.** It says less than the tag.
- **Every icon of the game, for `{icon:ID}`.** The picker does not offer that tag.

## Known limits

- **`{spell:ID}` of another dungeon** is drawn only if that dungeon was opened in the same visit.
- **`{voleuse}`** and the other feminine class names stay as text.
- **A marker by a name only the game's chat knows** stays as text. MDT looks there last, in the
  client's `ICON_TAG_LIST` (`:196-197`): no source of ours lists those names, and the picker never
  inserts them.
- **A patch that renames a spell or changes its icon** shows here after
  `FORCE=1 npm run fetch:text-icons`.

## Neighbouring work

`useRouteDoc.ts`, the layers' id checks (#106) and `DungeonMap.tsx` (#104) are not touched. The new
end-to-end scenarios have a file of their own, since #106 edits `text-objects.spec.ts`.

## Testing

**Unit.**

- `textRuns.test.ts`: a tag is a run of its own, inside a colour too; a lone brace, an empty pair and
  a tag holding a pipe stay text; a text holding one tag alone is visible.
- `iconTags.test.ts`: each row of MDT's table, in both cases and both languages; the bounds of an id;
  `{icon:ID}` and what MDT does not know.
- `textIcons.test.ts`, on the committed file: a spell, a class by its English and French names, and a
  specialization named with its class; an unknown one; every spell of MDT's own list is there in
  both languages, and every icon has its image in `public/icons/`.
- `scripts/text-icons.test.mjs`: MDT's two Lua files, copied verbatim as fixtures; a class page's
  lines captured from Wowhead in both languages; a class whose name or specializations disagree.

**Component** (jsdom). `TextLayer.test.tsx`: a marker, a role, a dungeon's spell, a spell from the
table, each with its name; the French names; an unknown tag left as written, in its colour.

**The codec.** A text made with MDT's picker comes from a real export,
`src/lib/mdt/__fixtures__/real-export-icons.txt`: its tags are read as written and leave byte for
byte.

**End to end,** in `e2e/text-icons.spec.ts`:

- the real export's icons stand in their lines, each as tall as the text, at two zooms;
- the images come from the site itself, and nothing is asked of another host;
- a route whose texts hold no such tag does not fetch the table;
- with the table's chunk gone, the tag shows as text;
- an icon turns with a rotated text.

**By eye.** A screenshot for Damien, and the in-game comparison the pull request spells out.

## Documentation

`README.md` (*Drawing on the map*, the data scripts), `NOTICE.md`, `AGENTS.md`'s table of generated
files, and the `mdt-pipeline`, `i18n`, `testing` and `mdt-update` skills.
