# Wowhead tooltip fixtures

Twenty-six responses captured verbatim from
`nether.wowhead.com/tooltip/<kind>/<id>?dataEnv=1&locale=<n>` — seven spells and six
creatures, each in two languages — and two from the test realm's address, below.

## Why they are committed rather than fetched

The tests read these files. They never call Wowhead. A suite that queried the live API would
depend on Wowhead being up, break whenever a patch reworded a spell, and be subject to their
rate limiting — for no gain, since what is under test is our parsing, not their uptime.

## Why real responses rather than hand-written HTML

`classifyLines` rests on one claim: **Wowhead renders the same lines in the same order
whatever the language**, so the meaning of each line can be decided once on English and
applied positionally everywhere else. HTML written by hand would satisfy that claim by
construction, and the test would prove nothing.

The pair is chosen to make the claim falsifiable:

| Fixture | Header lines | What it shows |
| --- | --- | --- |
| `dismember.{en,fr}` | 2 — range, then cast time | both fields land in the right place across languages |
| `fade-out.{en,fr}` | 1 — cast time only | a different shape, handled without a per-language rule |

`fade-out.fr` is the one that matters: its line reads **"Instantanée"**, which the English
pattern `/^instant$/i` does not match. Only positional mapping puts it in `castTime`. Were
anyone to replace it with per-language regexes, that test would fail.

Both `fade-out` responses also carry a separate `buff` block. `tooltipLines` reads the first
table only, so "Invisible." must never appear in a spell's fields — there is a test for that.

## Header lines with no `<br />` between them

Not every header line ends in a `<br />`. Five pairs carry a line Wowhead closes with markup
instead, which read as plain text runs into its neighbour:

| Fixture | Header | What it shows |
| --- | --- | --- |
| `blood-drain.{en,fr}` | `60 yd range` then a nested table `2.5 sec cast` / `4 sec cooldown` | the shape behind "60 yd range2.5 sec cast", filed as a cast time |
| `wall-of-sparks.{en,fr}` | the same with `Instant` | "100 yd rangeInstant" matched no pattern, so both fields vanished with no warning |
| `ritual-of-blazebinding.{en,fr}` | a nested table `100 Energy` / `Unlimited range`, then `5 sec cast` after it | the cast time sits *past* the nested table, so the header has to be read to its own end, not to the first `</td>` |
| `greater-invisibility.{en,fr}` | `Instant` then a `Requires Mage` div | a class requirement opening a div |
| `felstone.{en,fr}` | an `Item Effect` div, then `2 sec cast` | a div *closing* ends a line too; and that div is a `q0`, which the description pattern accepts, so the description is read past the header |

In each pair the French renders the same lines in the same order — "Énergie : 100",
"Requiert Mage", "[Item Effect]" — so the positional mapping holds for these shapes as well.

## The creature fixtures

`tooltip/npc/<id>` renders a name and then **up to four further rows** — a title, the
`[Level n ]Type (Classification)` line, the creature's family, its reaction — of which only
the order is fixed. Which ones a given creature has varies, so the classification's index does
too, and `classifyNpcLines` decides it once on English exactly as `classifyLines` does.

Six pairs, each breaking a parser the others let through:

| Fixture | Renders | What it shows |
| --- | --- | --- |
| `npc-ritual-chieftain.{en,fr}` | `Humanoid (Elite)` / `Humanoïde (Élite)` | the ordinary shape, and the classification dropped in both languages |
| `npc-ravi.{en,fr}` | a boss | its tooltip opens with a `wowhead-tooltip-npc-graphic` row holding the journal portrait — a row with no text, which has to fall away |
| `npc-infused-eggs.{en,fr}` | ` (Normal)` / ` (Standard)` | a creature Wowhead gives no type at all, so the split has to yield nothing rather than an empty string |
| `npc-twinfang-harrower.{en,fr}` | `Beast (Elite)` then `Chimaera` | **Wowhead puts no newline between those two rows.** Split the text on newlines and the type comes back as `Beast (Elite)Chimaera` |
| `npc-belath-dawnblade.{en,fr}` | a title, `Level 82 - 90 Humanoid (Normal)`, a reaction | the classification is the *second* of three lines, and carries a level **range** |
| `npc-zuljarra.{en,fr}` | `Level ?? Humanoid (Elite)` | a level that is not a number, which is why the prefix is stripped up to its last digit *or question mark* |

The last three are why "the line below the name" is not the rule and "Level" is not a word the
parser may look for: French renders `Niveau 82 - 90 Humanoïde (Standard)`.

Both `npc-ritual-chieftain` responses are also the pair behind the "Wowhead agrees with MDT"
check: `270306` is the reference entry of `content/altar-of-fangs/`, and its English name here
is what proves the two sources share an id space.

## The test realm's fixtures

`frost-bolt.ptr` (spell 1325286) and `npc-sadistic-mindbender.ptr` (npc 276004) come from
`nether.wowhead.com/ptr-2/tooltip/<kind>/<id>?locale=0`. The live address answered 404 for both when
they were captured, and this one answers in English whatever the `locale`. They feed `fetchLabel`
(`scripts/wowhead-fetch.mjs`), which turns to it for what the live game lacks.

## The class page

`class-hunter.{en,fr}.html` hold the lines of `wowhead.com/hunter` and `wowhead.com/fr/hunter` that
name the class (`g_pageInfo`) or link one of its specializations (`spells=-12.<class>.<spec>`), each
line verbatim and the rest of the page left out: a page weighs over a megabyte. They feed
`parseClassPage` (`scripts/text-icons.mjs`).

The French page is the one that matters. Its introduction links *Beast Mastery* again, with another
icon (`ability_hunter_beasttaming`), so only the *Specs* list may be read.

## Refreshing them

```bash
curl -s "https://nether.wowhead.com/tooltip/spell/1306911?dataEnv=1&locale=0" \
  -o scripts/__fixtures__/wowhead/dismember.en.json
```

Locale codes live in `WOWHEAD_LOCALES` (`scripts/config.mjs`) and were established by probing,
not from documentation: `0` is English, `2` is French.

The class page's fixtures are the lines of a page that hold `g_pageInfo` or `spells=-12.`, as they are.
From the source of `https://www.wowhead.com/hunter`, saved as `hunter.html`:

```bash
grep -E 'g_pageInfo|spells=-12\.' hunter.html > scripts/__fixtures__/wowhead/class-hunter.en.html
```

The French page is `https://www.wowhead.com/fr/hunter`, for `class-hunter.fr.html`.
