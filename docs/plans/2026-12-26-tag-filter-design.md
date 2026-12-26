# Putting a reader's tags forward — design

Issue: #139, "Filter the briefing and the map by the role a reader plays".

## The problem

A dungeon's Overview and a route's briefing show every `prio: 1` spell of every mob they list, to
everyone. A healer reads past every kick to find the dispels; a tank reads past every dispel to find
the busters.

Counted on 2026-12-26 over the 260 base cards of the current season's eight dungeons, by parsing
each card's frontmatter and joining it to `src/data/generated/<slug>.json`:

| Tag | All rows | `prio: 1` rows | Share of `prio: 1` |
| --- | --- | --- | --- |
| `dodge` | 345 | 206 | 50 % |
| `dispel` | 90 | 67 | 16 % |
| `kick` | 82 | 63 | 15 % |
| `tank` | 64 | 48 | 12 % |
| `soak` | 31 | 27 | 7 % |
| `ignore` | 63 | 3 | 1 % |
| `frontal` | 2 | 0 | — |
| none | 3 | 0 | — |

680 rows, 414 of them `prio: 1`. A row carries one tag. Of the 105 rows MDT gives a dispel type, 24
carry a tag other than `dispel`.

Two things follow. Half of what the pages show is `dodge`, which concerns everyone: a filter that
only removed what is not the reader's would leave a healer 206 `dodge` chips to read past. And
nothing in the repository says which role a tag is for: `docs/writing-cards.md` defines `frontal`
and `dodge` alone.

## What was decided

Each line is a choice made with the maintainer on 2026-12-26.

1. **Tags, not roles.** The reader picks spell tags. A role would need a tag-to-role table, and that
   table is wrong for some classes: an interrupt or an enrage dispel does not follow the role.
2. **Dimmed, not hidden.** A spell outside the pick stays on the page, dimmed. No row, trap or mob
   leaves the page, and the shortlist (`earnsARow`) does not move.
3. **The Overview and the route's briefing.** The map's pips, a mob's card in the codex and a pull's
   briefing in the route panel are left as they are.
4. **Picked, not switched off.** The reader picks the tags to put forward, and everything else dims.
   A healer clicks `dispel` once, where switching off would take four clicks. With nothing picked,
   both pages read exactly as they do today.

## What the reader sees

A row of buttons, one per tag, each in its tag's colour and carrying its tag's label (`tag.*`,
already translated). It sits above the mob table on the Overview, where it also governs the boss
cards further down, and under the route's name on the briefing.

- A button is pressed or not (`aria-pressed`). Pressing it adds its tag to the pick; pressing it
  again takes it out.
- A button is drawn for each of `kick`, `frontal`, `dispel`, `tank`, `dodge` and `soak` that a chip
  of the page counts as, in the order a mob's card sorts them (`TAG_ORDER`, `MobCard.tsx`), **and
  for each tag in the pick**. The second half matters:
  a tag picked on one dungeon and absent from the next would otherwise dim a whole page with no
  button to undo it.
- `ignore` has no button. A spell tagged `ignore` is nobody's to handle, so it dims as soon as
  anything is picked — unless MDT gives it a dispel type and `dispel` is picked, by the rule of
  *What a chip counts as*. `todo` never reaches a chip.
- A page with no chip draws no row of buttons, whatever is picked: nothing there dims, so nothing
  there needs taking back, and a pressed button would stand alone above an empty page. A route that
  holds no mob is such a page.
- A dimmed chip keeps its place, its link to the codex and its text. It is drawn at reduced opacity.

The pick is the reader's. The browser keeps it, so it holds on the next page, the next dungeon and
the next visit.

## What a chip counts as

A chip stays lit when the pick is empty, or when the chip counts as one of the picked tags. It
counts as:

- each tag its cards wrote (`HighlightSpell.tags` — a chip merges the ids that share a name, so it
  can hold several);
- `dispel`, when it carries a dispel type from MDT, whatever its written tag. The chip already
  prints that type beside the tag, and a healer who picked `dispel` has to see the 24 dispellable
  spells tagged otherwise;
- `kick`, when it has no written tag and MDT flags it interruptible. `SpellChip` already prints
  `kick` in that case.

A chip that counts as nothing — no tag, no dispel type, not interruptible — dims with any pick.

## How it is built

**`src/lib/tagFilter.ts`**, pure and run in Node:

- `PICKABLE`, the six tags a reader can pick, in the order of the buttons;
- `countsAs(spell: HighlightSpell): SpellTag[]`, the rule above;
- `isDimmed(spell, pick)`;
- `parsePick(stored: string | null)` and its inverse, which drop anything that is not a pickable
  tag, so a value written by hand or by an older version reads as a smaller pick, never an error.

**`src/lib/tagPick.tsx`**, the state, on the model of `src/lib/keyLevel.tsx`:

- `TagPickProvider` holds the pick in state, read from `localStorage` under `keystone-tags` when it
  mounts, and written back on each change inside a `try`, as `useWeeklyAffix` does. Blocked storage
  leaves a pick that holds until the page is left.
- `useTagPick()` returns the pick and a `toggle(tag)`.
- With no provider the pick is empty and `toggle` does nothing, as `useKeystone` reads +10 with no
  provider. The provider is mounted once, in `src/main.tsx` beside `LocaleProvider`, and in the test
  render helper (`src/test/render.tsx`).

**`src/components/highlights/TagFilter.tsx`** takes the page's chips, works out which buttons to
draw, and draws them. `HighlightsPage` gives it the chips of its mobs and bosses; `RouteBriefing`
those of every pull.

**`SpellChip`** reads `useTagPick()` and dims itself. It is drawn only by `MobTable` and `BossStrip`,
which only these two pages use, so no other page changes. `MobTable` and `BossStrip` are not
touched.

Two other shapes were set aside. Passing the pick as props from each page crosses three components
to reach a chip. A store outside React needs no provider, but every test would share it.

## What the pick never reaches

The pick is written to `localStorage` and nowhere else. `toggle` touches state and storage and never
the route's actions, as `setAffix` does not. It is not in the address, so a link shows its reader
their own pick, not the sender's. A route, a session and an MDT string carry nothing of it.

## Testing

- **Unit, `src/lib/tagFilter.test.ts`:** what a chip counts as, case by case — a written tag, several
  tags on a merged chip, a dispel type under another tag, an untagged interruptible spell, a chip
  that counts as nothing, `ignore`; `isDimmed` with an empty pick, a matching one and another; the
  pick read back from storage, from garbage, and from a value holding an unknown tag.
- **Unit, `src/lib/tagPick.test.tsx`:** the pick persists, an unreadable value starts empty, blocked
  storage does not throw, and no provider reads an empty pick.
- **Component:** `TagFilter` draws the tags of the page and those of the pick, in order, in both
  languages, and nothing on a page with neither; `MobTable` and `BossStrip` dim the right chips
  after a click, with real cards.
- **Page:** `HighlightsPage` and `RouteBriefing` each show the row, dim on a pick, and read as before
  with none.
- **End to end:** a tag picked on a dungeon's Overview dims the other chips at their real opacity,
  outlasts a reload and is still picked on a route's briefing; the address and the link a briefing
  copies are the same with and without a pick.

## Documentation

- `README.md`: *Reading the briefing* describes the buttons, and *Routes* says the briefing has them.
- `.claude/skills/testing/SKILL.md`: the new suites in the coverage table.
- `src/lib/i18n/en.ts` and `fr.ts`: the label of the group of buttons. The tags' own labels exist.

## Out of scope

- **The map's pips.** The legend's `K`, `F`, `T`, `D` and `?` toggles stay as they are, unremembered.
  The issue's title names the map; the maintainer left it out.
- **A mob's card and a pull's briefing in the route panel.**
- **Dispels by class.** Narrowing `dispel` to what one class removes needs a class-to-type table kept
  true across patches.
- **The `dodge` tag itself.** It carries half the chips, and a filter makes that visible. Tightening
  it is work on the cards.
- **A definition of each tag** in `docs/writing-cards.md`, which defines two of the eight today.

## Known costs

- A dimmed chip has less contrast than the page's text. The reader asked for it, and one click
  restores it.
- Two tabs open at once do not follow each other's pick until a reload. The affix and the language
  behave the same way.
