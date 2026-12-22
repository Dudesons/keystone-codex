---
name: i18n
description: How keystone-codex speaks two languages — typed dictionaries, language detection, locale-suffixed content under content/, and spell and creature labels localized from Wowhead. Read before touching src/lib/i18n/, adding a UI string, translating a content/ entry, or adding a language.
---

# Internationalization

The app speaks English by default, and French when the browser asks for it. Three separate
systems share the load, and **they must not be confused**:

| | UI chrome | Written content | Game terms |
| --- | --- | --- | --- |
| What | Buttons, headings, legends, messages | Threats, traps, spell notes, prose | Dungeon names, mob names, spell names and descriptions, class and specialization names, named map points |
| Where | `src/lib/i18n/en.ts` and `fr.ts` | `content/<dungeon>/*.md` and `*.fr.md` | `src/data/generated/` |
| Who writes it | You, by hand | RwlRwlRwlRwl, by hand | **The pipeline** — MDT and Wowhead |
| When | At build time | At build time (`codexData` plugin) | `npm run fetch:assets`; `npm run fetch:text-icons` for the names of classes and specializations; `npm run extract` for dungeon names and map points |

**The rule that matters: no game term is ever translated by hand.** Writing `'Démembrer'` into
`fr.ts` is a bug, not a translation — that name comes from Wowhead and updates itself on the
next patch.

---

## 1. UI chrome (`src/lib/i18n/`)

| File | Role |
| --- | --- |
| [locales.ts](../../../src/lib/i18n/locales.ts) | `LOCALES`, `Locale`, `DEFAULT_LOCALE`, `isLocale` |
| [en.ts](../../../src/lib/i18n/en.ts) | The reference dictionary |
| [fr.ts](../../../src/lib/i18n/fr.ts) | The translation, typed against English |
| [dictionaries.ts](../../../src/lib/i18n/dictionaries.ts) | `DICTIONARIES`, the dictionary of each locale |
| [detect.ts](../../../src/lib/i18n/detect.ts) | `resolveLocale` — a pure function |
| [format.ts](../../../src/lib/i18n/format.ts) | `translate`, `pluralize`, `formatNumber`, `formatPercent`, `formatHealth` |
| [context.tsx](../../../src/lib/i18n/context.tsx) | `LocaleProvider`, `useI18n` |

### Completeness is a compile-time invariant, not a test

`fr.ts` is declared as `Dictionary`, that is `Record<keyof typeof en, string>`. A missing key
**or an extra one** fails `tsc -b`. That is why there is no external i18n dependency here: a
library would only catch this at runtime.

**Do not write a test comparing the key sets** — it would duplicate the compiler.

### Adding a string

1. One entry in `en.ts`, one in `fr.ts`. Keys read `domain.thing`.
2. In the component: `const { t } = useI18n()`, then `t('domain.thing')`.
3. Parameters: `t('mob.pull', { n: 3 })` substitutes `{n}`. An unknown placeholder is left
   visible rather than blanked — a `{oops}` on screen names its own culprit.

### Plurals: `key.one` and `key.other`

`plural('common.units', n)` picks through `Intl.PluralRules`. This is not over-engineering for
two languages: **English and French diverge at zero** ("0 units" against "0 unité"). `n` is
available as a placeholder without passing it.

The `PluralKey` type only accepts bases that have *both* `.one` and `.other`.

### Numbers and percentages

Go through the context's `formatPercent` / `formatNumber`, never `toFixed()`: French writes
`82,5 %`, not `82.5%`. `formatPercent` takes a value **from 0 to 100**, as `routeStats`
produces it.

### What is not chrome and does not get translated

- **`DEFAULT_ROUTE_NAME`** in [useRouteDoc.ts](../../../src/lib/mdt/useRouteDoc.ts) —
  `'New route'`. It is **data**: serialized into the MDT string, persisted to `localStorage`,
  replicated to Y.js peers. Translating it would show two teammates two different names.
- **Codec diagnostics** (`'CBOR: truncated string'`) stay in English in the code and surface
  as-is. Whoever sees one is filing a ticket, not adjusting their paste.
- **The four user-facing errors** are the exception: they go through
  [`MdtUserError`](../../../src/lib/mdt/errors.ts), which carries a `code` and `params`, and
  `RoutePanel` translates them through the `mdtError.*` keys. Tests assert the **code**, never
  the sentence.

---

## 2. Written content (`content/`)

### Suffix, not folder

`134251-seneschal-mbara.md` carries the base language; `134251-seneschal-mbara.fr.md` carries
the translation. Both in the **same folder**, which makes it visible at a glance what is
translated — a parallel `content/fr/` tree would need a diff, and translation here will always
be partial. It also leaves [scaffold-content.mjs](../../../scripts/scaffold-content.mjs)
untouched: one stub per mob.

Path splitting tests the suffix against `LOCALES`, **not** against "any two letters": a mob
slug can legitimately end in a two-letter segment.

### Field-by-field merge, not replacement

A translation layers over the base; `spells` merge by `id`. Concretely:

```yaml
# 270306-ritual-chieftain.md — the base carries the judgements
threat: high
role: melee
spells:
  - id: 1306911
    tag: tank
    prio: 1
    note: "581k physical on the current target."

# 270306-ritual-chieftain.fr.md — the translation carries text only
spells:
  - id: 1306911
    note: "581k physique sur la cible actuelle."
```

**`threat`, `role`, `tag` and `prio` are not repeated in the translation.** They are
judgements, not language: duplicating them guarantees they drift apart eventually. A field
absent from the translation falls back to the base; an entry with no `.fr.md` at all renders
from the base, which preserves the "a mob with no entry still renders" invariant.

[270306-ritual-chieftain](../../../content/altar-of-fangs/270306-ritual-chieftain.md) and its
`.fr.md` are the reference pair, and serve as the fixture for
[content.test.ts](../../../src/lib/content.test.ts).

### The fallback says so on screen

`MobContent` carries a `fallback: MobFallback` naming which of `trap`, `prose` and the spell
notes resolved out of the base rather than out of the translation, and `MobCard` marks each one
with the base locale's own code — `EN`, from `DEFAULT_LOCALE`, not the word "English".

It exists because of the **spell note specifically**. A row shows our note *instead of*
Wowhead's description, so an untranslated note hides a French description that was already
there. The note stays anyway — it is a judgement about the pull, the description is a tooltip —
and the mark is what stops that being a silent swap. Conditioned on the note actually being
what the row shows: a compact row hides notes, and a row showing only the description is
already in the reader's language.

`fallbackOf` mirrors the expressions that picked each value, so the two cannot disagree. A
missing `.fr.md` and a `.fr.md` that omits the field are the same condition — `?.` collapses
them, and there is no second branch to cover. A field empty on both sides is not a fallback.

### Two sweeps guard the French entries, and both need the fixtures

[content.test.ts](../../../src/lib/content.test.ts) sweeps all of `content/` for two failures
that are invisible in review:

- **Cross-links.** `marked` emits the href verbatim, so `#/d/<slug>/mob/<npcId>` is not a
  degraded link — no route serves it and the catch-all sends the reader home. The sweep checks
  the shape *and* that the target mob is in that dungeon.
- **Spell names.** A French sentence naming a spell in English disagrees with the row printed
  beside it. The sweep reads **emphasised spans**, not any occurrence: naming a spell in
  emphasis is the house style, and it is the only unit that can be checked without flagging the
  `Disruption` inside `Essence Disruption` — a name from Method's guide that `spells.json` does
  not carry, so it stays English on purpose. It also **skips fields still falling back**, which
  is only possible because of `fallback` above.

Both sweeps, and the fallback tests, take their subjects from `content/__fixtures__/` rather
than from the pool. The subjects used to be *found* by scanning for content nobody had
translated, which works only while the translation is unfinished — the one thing it is meant to
stop being. `263109-*` there is a written base with a deliberately half-finished `.fr.md` (trap
translated, one of two notes translated, no prose), and `_dungeon.md` is a plan with no
translation — its route plan written, its affixes as the scaffold left them, and beside it a
`.fr.md` that is the French template untouched. **Keep them partial.**
`270306-ritual-chieftain.md` in the same folder is a different fixture — the untouched scaffold
stub, byte-checked by `content-stub.test.mjs`.

### A heading over nothing is no writing

The plan template carries `## Route plan` and `## Affixes` over help comments, and every
`_dungeon.fr.md` its French pair. `renderBlock` ([markdown.ts](../../../src/lib/markdown.ts))
leaves out a heading with nothing under it, and `registerCards` counts a body of headings alone
as no prose. That second half is the one the translation needs: headings in French are not a
translation, so a French plan still left as the template falls back to a written English one
instead of hiding it.

### A closed frontmatter vocabulary gets keys; free text does not

`threat` and `role` are both written by hand in the frontmatter, and both come from a fixed
list the scaffold template prints. They are **not** game terms, so they are translated —
`threat.*` and `role.*` keys, resolved at render time. `trap`, `note` and the prose are free
text and live in the `.fr.md` instead.

The trap to avoid: rendering a frontmatter value straight into the page. `role` stays typed
as free text, because the file is hand-written and a typo must render as itself rather than
as a raw `role.healer` on screen. `isRole()` is the guard that decides:

```tsx
{isRole(content.role) ? t(`role.${content.role}`) : content.role}
```

Add a value to `ROLES` and `tsc` will demand the matching key in both dictionaries.

### The locale travels as a parameter

`getMobContent`, `getDungeonContent`, `contentProgress`, `getIndicators` and `kickList` all
take a `locale` and **include it in their cache key**. That is not cosmetic: `hasTrap` is
computed from the merged content, so a trap written in only one language genuinely changes the
badges.

An explicit parameter rather than a module-level "current locale": a mutable variable would
make the caches non-deterministic and the tests order-dependent.

`contentProgress` counts what the reader **sees**, fallback included — the bar measures
readability, not translation progress.

---

## 3. Spell and creature labels (`scripts/fetch-assets.mjs`)

Two passes, one shape: `tooltip/spell/<id>` fills `spells.json`, `tooltip/npc/<id>` fills
`npcs.json`, both keyed by id with a `text` block per locale. The parsing for both lives in
[wowhead-tooltip.mjs](../../../scripts/wowhead-tooltip.mjs), pure and pointed at captured
responses in `scripts/__fixtures__/wowhead/`.

### The Wowhead locale mapping is probed, not documented

```js
// scripts/config.mjs
export const WOWHEAD_LOCALES = [
  { lang: 'en', wowhead: 0 },
  { lang: 'fr', wowhead: 2 },
]
```

`0` → English and `2` → French were established **by probing**
`nether.wowhead.com/tooltip/spell/<id>?dataEnv=1&locale=<n>`, not read from documentation.
Wowhead does not publish that table.

**Probe before adding a language. Do not guess it.** A probe is one `curl` and a look at the
`name` field.

### What only the test realm has is read from it, in English

A preview season lists spells and creatures the live game does not have yet, and Wowhead's live
pages answer 404 for them. `fetchLabel` ([wowhead-fetch.mjs](../../../scripts/wowhead-fetch.mjs))
then reads `nether.wowhead.com/ptr-2/tooltip/<kind>/<id>?locale=0`, an address found by probing too.
It answers in English whatever the `locale`, so the entry holds English alone, and carries
`"ptr": true`. That mark does two things:

- `idsToFetch` asks for the id again on every pass, so the live game's label and its translations
  replace the entry on the first plain `npm run fetch:assets` after Wowhead has them.
- `wowheadUrl` links the spell to `wowhead.com/ptr-2/`, which has no page per language.

A spell or creature the live game does have keeps its live label, even where the test realm renamed
it: one label serves every season.

### `parseTooltip` classifies by position, not by multilingual regex

The tooltip renders `name / [range] / [cast time]`. The patterns recognizing those lines
(`/range$/i`, `/cast$/i`) match **English only**: French renders "Portée illimitée" and
"3 s d'incantation".

Rather than maintaining one regex set per language, `classifyLines()` classifies **once** on
the base language, and the other locales apply the same mapping **by index**. Wowhead renders
the same lines in the same order regardless of language — verified across all 875 spells in
the pool, zero divergence.

When line counts differ, the script **does not guess**: it keeps name and description, leaves
`castTime`/`range` empty, and warns. The app already tolerates their absence.

### Shape of `spells.json`

`id` and `icon` are language-independent and stay at the top; the rest moves under `text`:

```json
"1306911": {
  "id": 1306911,
  "icon": "ability_criticalstrike",
  "text": {
    "en": { "name": "Dismember", "range": "Unlimited range", "castTime": "3 sec cast", "description": "…" },
    "fr": { "name": "Démembrer", "range": "Portée illimitée", "castTime": "3 s d'incantation", "description": "…" }
  }
}
```

`getSpell(id, locale)` falls back to `DEFAULT_LOCALE` when a locale is missing: Wowhead does
not translate everything, and a recent spell ships in English first. That is not an error, it
is the normal path.

**Adding a language to `WOWHEAD_LOCALES` requires `FORCE=1 npm run fetch:assets`**: the cache
only considers entries without a `text` block as needing work — it cannot tell that a
secondary locale is missing.

### Creature labels work the same way, with two differences

`npcs.json` holds `{ id, text: { <locale>: { name, type? } } }` — no icon, since a mob's
artwork is its `displayId` portrait and does not depend on language.

**MDT stays the authority on the English name.** It is the identity every `content/` file,
spell note and test is keyed on, so Wowhead's English is spent *checking* it: a disagreement
means a wrong id, and renaming the mob on that basis would be invisible — it would simply
start displaying another creature. In a preview it can also mean MDT is ahead: seven of Thraegar's
Stand's mobs have another name on Wowhead's test realm.

**The app reads that name from the dungeon's own file, never from `npcs.json`.** The table is a
cache with one name per npc id, and it is wrong twice over: a plain `npm run fetch:assets` never
revisits an entry it already holds, so a mob MDT renames keeps its old name there; and MDT can list
one npc id several times under different names, as it does The Stonecore's Millhouse Manastorm
(Frost), (Fire) and (Arcane). **The translations do come from the table**, so a renamed mob keeps
the French of its old name until `FORCE=1 npm run fetch:assets` — one reason `mdt-update` puts that
run behind a patch rather than behind an MDT bump alone.

**The classification line is found by index, not by "the line under the name".** A creature's
header runs to four further rows — a title above, then `[Level n ]Type (Classification)`, then
its family and its reaction — and which are present varies per creature. Only their order is
stable across languages, so `classifyNpcLines()` decides once on English exactly as
`classifyLines()` does. French renders `Niveau 82 - 90 Humanoïde (Standard)`: the
classification is parenthesised and the level prefix ends at its last digit **or question
mark** (`Level ??`), which is why neither needs a rule per language.

Wowhead also runs some of those rows together with no newline between them, so the lines are
read out of the markup rather than out of the whitespace. `README.md` in the fixtures folder
says which capture pins which of these.

`getNpcLabel(enemy, locale)` in [data.ts](../../../src/lib/data.ts) is what the UI calls, and
its two fields fall back to different places: a translated **name** to MDT's, the **type** to Wowhead's
English and then MDT's `creatureType` — Wowhead files some creatures under no type at all, and
an English "Totem" in a French card beats an empty space.

### Class and specialization names come from a table of their own

The icon tags of MDT's text objects (`{Mage}`, `{spec:62}`, `{spell:2825}`) are named by
`src/data/generated/text-icons.json`, which `npm run fetch:text-icons` writes (a spell of the open
dungeon takes its label from the dungeon instead): for each spell of MDT's picker, each class and
each specialization, an `icon` and a `text.<lang>.name`. A class's names are read from its Wowhead
page, in every language of `WOWHEAD_LOCALES`, and a class goes by its name in any of them, whichever
language the reader chose. Wowhead gives the masculine form, so a feminine one (`{voleuse}`) stays as
text. A specialization is named with its class, `Arcane Mage`. As with
`spells.json`, a language an entry lacks falls back to English.

The three roles and the raid markers are not in that table: they are interface words, `textIcon.*` and
`marker.*` in `en.ts` and `fr.ts`.

### Map points that name themselves come from MDT, not Wowhead

A map point with no spell — "Snitch %d Interrogated", "Witherbark Prisoner" — names itself with a
key into MDT's string table, and MDT ships the translations in its `Locales/<client>.lua` files.
`npm run extract` reads them for every `client` in `WOWHEAD_LOCALES` and writes them into the
dungeon's file as `info.text.<lang>`; the `mdt-pipeline` skill has the detail. Nothing about them
goes through Wowhead or `fetch:assets`, and none of them belongs in `fr.ts`.

The same goes for what unlocks a graveyard or a shortcut — "Unlocks after defeating Grimrail
Enforcers", "Se déverrouille après avoir vaincu les Massacreurs du Tristerail". MDT translates it,
the extraction writes it as the point's `info.text.<lang>.description`, and only the landmark's
title — "Graveyard", "Shortcut" — is an interface word in `en.ts` and `fr.ts`.

### Dungeon names come from MDT too

A dungeon names itself with a key into the same string table — `L["DenOfNalorakk"]`, "Antre de
Nalorakk" — and `npm run extract` writes its names as `text.<lang>.name`, in the dungeon's file and
in its row of `dungeons.json`. `dungeonName(slug, locale)` in [data.ts](../../../src/lib/data.ts)
is what every view calls: it reads `dungeons.json`, which the main chunk holds, so a name never
waits for its dungeon to load, and it falls back to English, then to `englishName`.

**`englishName` is the dungeon's identity, not a name to show.** Its slug is made from it — and so
are URLs, `content/` folders and storage keys, which must not move — but it can differ from what
the game calls the dungeon in English: MDT's `mapInfo` says "King's Rest" where its string table
says "Kings' Rest". The app shows the string table's.

**The English name stays in sight on the dungeon's own page.** Guides and groups name dungeons in
English, so `DungeonHeader` sets it beside a translated title, marked `lang="en"`, whenever it
differs. The home grid, the search rows and `/tips` show the reader's language alone.

### Wowhead links

`wowheadUrl(spellId, locale)` in [data.ts](../../../src/lib/data.ts). English is served at the
domain **root** and takes no prefix, other languages do — hence the special case rather than a
uniform interpolation. A spell marked `ptr` leads to the test realm's site instead.

---

## 4. Adding a language

Six steps, in this order. There is deliberately no script for them: they are run once every
couple of years, and a script would be one more thing to keep true.

**1. Probe the Wowhead locale code.** It is not documented anywhere, so do not guess it:

```bash
curl -s "https://nether.wowhead.com/tooltip/spell/1306911?dataEnv=1&locale=3" | head -c 200
```

Read the `name` field. `Dismember` means you found English again, not German. Walk the small
integers until the language matches.

**2. Declare it.** One entry in `LOCALES`
([locales.ts](../../../src/lib/i18n/locales.ts)) and one in `WOWHEAD_LOCALES`
([config.mjs](../../../scripts/config.mjs)), with the code you just probed and the game client's
locale — `deDE`, say — as `client`. That one is not probed: it is the name of a file in MDT's
`Locales/` folder, so look there. The `codexData` plugin then serves every dungeon a chunk for the
new language with no change of its own.

**3. Write the dictionary.** Copy `fr.ts` to `<lang>.ts`, translate the values, register it in
the `DICTIONARIES` map of [dictionaries.ts](../../../src/lib/i18n/dictionaries.ts). Do not chase the
key list by hand — `npm run typecheck` prints exactly what is missing or surplus, and keeps
failing until the file is complete. That is the whole point of the typed dictionary.

**4. Refetch the spells, with `FORCE=1`.**

```bash
FORCE=1 npm run fetch:assets
```

The per-spell cache check only looks at the base language, because a missing secondary label
is legitimate. Forgetting `FORCE=1` would therefore have meant "0 to fetch" and a silent
fallback to English across the pool — so `fetch-assets.mjs` now refuses to run instead,
naming the language it has never seen. Commit the regenerated `spells.json`: CI runs no
extraction script.

Then run `npm run fetch:text-icons`, with no `FORCE`: an entry that lacks a language is fetched
again, and the table's names in the new language come from it. Commit `text-icons.json`.

**5. Translate content if you want to.** Entirely optional and always partial: a mob with no
`<name>.<lang>.md` renders from the base. Nothing breaks by skipping this.

**6. Check both new and old.** `npm test`, then the app in the new language, then in the ones
that already worked — the switcher is in the header of the home and dungeon pages. Look at a
health too (`formatHealth` in `format.ts`): it relies on `Intl` compact notation abbreviating the
thousands, the millions and the billions, and a language that does not (German prints `972.977,0`,
Korean and Chinese count in 만 and 억) needs its own handling. And give `UNSCALED`
(`src/lib/damage.ts`) the language's words for "damage": a figure Wowhead does not have is found by them.

What you do **not** touch: mob names, spell names, spell descriptions. Those arrive localized
from the pipeline in step 4.

---

## 5. Testing

A component that displays text reads the context: a bare `render()` throws. Go through
[src/test/render.tsx](../../../src/test/render.tsx) — `renderEn` / `renderFr` — which forces
every test to state which language it is asserting in. A caller-supplied `wrapper` (a router)
is **nested inside** the provider, not overwritten.

`resolveLocale` and the functions in `format.ts` are pure: test them directly, without a DOM.

## Checklist before committing

1. `npm run typecheck` — this is what proves `fr.ts` covers exactly `en.ts`.
2. `npm test`.
3. Open the app **in both languages**: the switcher sits in the header of the home page and of
   each dungeon page. Check no hardcoded string is left.
4. If `WOWHEAD_LOCALES` or `fetch-assets.mjs` changed: re-run `npm run fetch:assets` and
   **commit `spells.json`** — CI runs no extraction script. A new language also needs
   `npm run fetch:text-icons` and `text-icons.json` committed.
