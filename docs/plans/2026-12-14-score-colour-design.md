# The efficiency score's colour — design

**Goal:** a mob's efficiency score is painted the colour MDT paints it: rated against the
dungeon's typical mob, not against a fixed scale.

**Tracks:** Dudesons/keystone-codex#99.

## Measured

**MDT 6.3.35** (`Modules/DungeonEnemies.lua`, `MDT:GetEfficiencyScore`, lines 529–563; the
`ptr-12.2` checkout carries the same code) colours a score in three steps:

1. **The dungeon's typical efficiency.** `typicalEfficiency()` scores every entry of
   `MDT.dungeonEnemies[idx]` that is not `isBoss` and has forces and health, sorts the scores and
   takes the median: `(scores[floor(m)] + scores[ceil(m)]) / 2` with `m = (n + 1) / 2`. With no
   such entry it returns `nil`.
2. **A ratio scale.** `value = 0.5 + 0.5 * log2(score / typical)`, clamped to 0..1. Half the
   typical score is 0, the typical score 0.5, twice the typical score 1. A score of zero or less
   is 0. Without a typical value, `value = score / 10`.
3. **The ramp, unchanged:** `RGBToHex(min(1, 2 * (1 - value)), min(1, 2 * value), 0)`. Red at
   0, yellow at 0.5, green at 1.

**Ours.** `scoreColor` in `src/lib/contribution.ts` applies the same ramp to `score / 10`,
always. Its only caller is `MobStats`, which the map's tooltip and the route's mob panel both
mount.

**What moves.** From the committed `src/data/generated/*.json`, almost every scored mob changes
colour, in every dungeon that has mobs: Murder Row 20 of 20, Voidscar Arena 24 of 24, Iron Docks
23 of 24. The typical score runs from 0.94 (Uldaman) to 47 (Sanguine Depths). Under `score / 10`,
Iron Docks (30.5), Sanguine Depths (47.2) and The Underrot (10.8) are green from end to end.

Our `dungeon.enemies` holds one entry per MDT enemy index (`mdtIdx` runs 1..N without a gap in
every generated file), so a median over it is a median over MDT's list.

## Design

### Two functions in `contribution.ts`

```ts
typicalScore(dungeon: Dungeon): number | null
scoreColor(score: number, typical: number | null): string
```

- **`typicalScore`** is MDT's `typicalEfficiency`. It scores each enemy with `contribution`,
  so the formula exists once: `contribution` already returns `score: null` exactly where MDT's
  filter drops an enemy for no forces or no health. It leaves out `enemy.isBoss`, takes the
  median, and returns `null` when nothing is left.
- **`scoreColor`** takes the typical value as an argument rather than the dungeon. The scale
  is tested on plain numbers, and the median on its own. `null` keeps MDT's fallback,
  `score / 10`, so the bounds the old ramp was tested at still hold under `null`.
- **`MobStats`** paints the score with `scoreColor(score, typicalScore(dungeon))`. The median
  sorts at most 45 scores per render, so nothing is memoised.

### MDT's `isBoss`, not the card's rank

The median leaves out what MDT leaves out. A card's `rank` keeps deciding how a mob is shown:
its badge, its outline, the list it is filed under. The median is a number MDT computes over
its own flag. Computing it from our ranks would give a colour MDT shows nowhere.

Only Ruby Life Pools tells the two apart today. Four MDT bosses there give forces (Defier
Draghar 30, Thunderhead 48, Flamegullet 40, High Channeler Ryvati 30), and our cards rank all
four `miniboss`. The median is 2.572 by `isBoss` and 3.233 by rank, and 12 of the dungeon's 14
colours differ between the two. No card promotes a mob to `boss`.

`AGENTS.md`'s rank invariant says nothing but `getIndicators` may read `enemy.isBoss` to decide
how a mob is shown. It is reworded to draw that line once for every case: a number MDT computes
from its `isBoss` follows its `isBoss`, and what a mob is shown as follows its rank.
`typicalScore` is named as one such number. Damien chose this wording over a second, separate
exception, because the key-level work for #90 reads `isBoss` the same way for Tyrannical health.

### Not changed

`channel()` rounds a colour byte (`Math.round`). MDT formats the float with `%.2x`, which in
reference Lua 5.1 casts to an integer, so it truncates. Whether WoW's Lua does the same has not
been verified. The two are at most one byte apart, which no reader can see. The tests use values
whose bytes come out the same either way.

## Testing

- **Unit (`contribution.test.ts`).**
  - The scale on plain numbers: the typical score is `#ffff00`, twice it `#00ff00`, half
    `#ff0000`. Beyond those, it stays clamped. Hand-worked between them: 3 against 4 is
    `#ff9500` and 7 against 4 is `#31ff00`. A score of zero is red. With no typical value, the
    old bounds still hold.
  - The median on a dungeon built in the test: odd and even counts, input out of order, bosses,
    zero-force and no-health enemies left out, and `null` when nothing is left.
  - Anchored on committed data, hand-derived from the raw `count`, `health` and `totalCount`
    with MDT's formula, never by running our code. Murder Row's typical score is 2.5283, the mean
    of Felonious Mage's 2.4339 and Seductive Sayaad's 2.6227. Bribed Captain is then `#2eff00`
    where `score / 10` gave `#ffe400`. Ruby Life Pools' median is 2.5718, its four MDT bosses
    left out even though the cards rank them miniboss.
- **Integration (`MobStats.test.tsx`, jsdom).** The score's colour is the one the dungeon's
  typical score gives, so it fails if `MobStats` passes no typical value or the rounded score.
- **End-to-end.** Nothing new. The colour is an inline style, which jsdom reads as a browser
  does, so a real browser would prove nothing the integration test does not.
