# Ability damage scaled to the key level — design

**Goal:** the damage an ability deals, wherever a mob's card or its trap quotes it, is the damage it deals at
the key level picked in the header, as its health already is.

Damien asked for it on 2026-12-16: the header's level changes a mob's health and leaves its abilities as they
were.

## Measured

### What a figure stands for

Wowhead's tooltips, which `spells.json` holds and our notes quote, give the damage of a **Mythic 0**. At level
`L` it is multiplied by

    1.07 ^ min(L − 1, 9) × 1.1 ^ max(0, L − 10)

and, from +10, by **1.20** for a mob (Fortified) or **1.15** for a boss (Tyrannical). The first line is the
curve MDT gives health. The second differs from it: Tyrannical is 1.25 for health.

Checked against damage read in combat logs from +19 to +21, for the 82 abilities of the current season whose
tooltip holds one figure: 60 are within 5 % and 71 within 10 %, with a median ratio of 0.999. What is left is
mostly tank hits, about 10 % lower. The figure is the damage **before** armour and defensives.

The logs say nothing about the levels in between. There, the curve is MDT's.

### Where the figures are

| Text | Figures | Written |
| --- | --- | --- |
| Wowhead's descriptions, 1,062 spells | 819 | `387930` |
| Our notes, traps and prose, both languages | 1,478 | `387k` |

A row shows our note *instead of* the description, and 672 of the 1,186 rows have one. Scaling the
descriptions alone would leave most of a card at Mythic 0, beside rows at +10.

### Which figures are not damage

- **Absorbs**: 20 of the 819, one each on 20 spells, such as "absorbs the next 250045 damage" or "causing the next
  142526 healing to be absorbed". Nothing we have says how they scale. English words them in two ways, which one
  pattern covers; our notes quote the same values.
- **Health**: our cards write it in words, `0.6 million health`, except four notes with `0.6M health`.
- **Everything else is damage.** Every other `k` of our cards was read: each is a figure of the mob's own
  spells, a total worked out from one, or another mob's. Four sentences write damage in words,
  `around 2.7 million on one target`.

### What Wowhead gets wrong

Some tooltips hold no real figure: `inflicting 10 Physical damage`, where the ability deals hundreds of
thousands. In the current season a note hides every one of them, by the rule of `writing-cards.md`. In the
preview, 17 rows show one.

## Decisions

1. **The figures change in place**, in the descriptions, the notes, the traps and the prose. A second figure
   beside the first would double the length of sentences that already hold two or three.
2. **Absorbs stay as they are**, in the description and where our text quotes them. An absorb is found in the
   English description, then by value in the other language and in our text, where `143k` stands for 142526.
3. **In our text, `k` and `M` mean damage, and health is written in words.** It is already so nearly everywhere.
   The four notes and the four sentences above are put right, in both languages, and `writing-cards.md` says it.
4. **An unscaled figure reads `?`.** The sentence still says what the ability does.
5. **Three significant digits**, `820k` and `1.64M`, in the notes' own style with the reader's decimal mark. The
   formula is right to a few per cent, so more would be noise.
6. **The card says what its figures are**: "Damage at +10, before armour and defensives", above its spells, when
   it quotes any.
7. **Tyrannical follows MDT's `isBoss`**, as it does for health. The game gives 1.15 to a boss's adds too, which
   MDT does not flag: theirs read 4 % high. Telling them apart would take data MDT does not have.

8. **The briefing page reads at +10 and says so.** It has no route, hence no level to pick, and +10 is already
   what a health reads where no route gives one. Its traps then agree with the cards they link to, until the
   reader picks another level there.
9. **A dungeon's summary quotes no figure.** The home page and the briefing page both show it, and nothing can
   scale it. One did, The Blinding Vale's "explodes for 291k", and loses its figure.

## Where

- `src/lib/damage.ts`, pure: `damageMultiplier(level, boss)`; `writtenAtLevel(html, enemy, level, locale)` for
  our text, already rendered, whose tags it skips; `tooltipAtLevel(text, enemy, level, locale)` for Wowhead's;
  `quotesDamage(text)` for the caption.
- `formatDamage` in `src/lib/i18n/format.ts`.
- `MobCard`: trap, notes, descriptions, prose, caption. `RoutePanel`: the traps of a pull's briefing. `BossStrip`,
  `MobTable`, `TrapList`: the traps of the dungeon's briefing page, through one `TrapText`.

## Left out

- **Tips**: none quotes a figure, and their words are about somebody's video.
- **Health written in our prose**: it stays a Mythic 0's, as before, under a header that scales it.
- **A point of the map**, such as an Iron Star: the damage is the players' to deal.

## Testing

- **Unit:** the multiplier at +1, +9, +10, +11 and +20 for a mob and a boss; both texts in both languages;
  absorbs; tags and links left alone; `?`.
- **Sweeps over the real data:** no figure a description or a card words as an absorb is scaled, and no card
  writes health with `M`.
- **Component:** each place follows the level, and the caption appears only where a figure does.
- **End to end:** pick another level in the header, and an ability's damage follows on the card; the briefing page
  gives it at +10.
