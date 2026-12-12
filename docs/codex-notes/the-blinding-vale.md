# The Blinding Vale — 26/26 written

Timer unknown (`_dungeon.md` left empty — not in `TIMERS`, and guessing it would be inventing
a technical detail) · 686 forces required · 6 bosses, 13 trash entries, 7 encounter adds.

## Verdicts — reviewed with RwlRwlRwlRwl

Weights are `count × placements`, i.e. the share of the 686 forces a group needs. The
**Threat** column is what the card carries after the review.

| Mob | Weight | Threat | Why |
| --- | --- | --- | --- |
| Sporeblight Belcher | **250** (36%) | `high` | Unavoidable to route around, 247k spore impacts, 291k on death, ten bodies |
| Lightgorged Lasher | 203 (30%) | `high` | Pollination buffs the whole pack for a **minute** unless the shield is broken |
| Overgrown Hydra | 175 (26%) | `medium` | Was `high` on the 339k Bullet Seeds; a frontal you sidestep is a clear answer |
| Lightfeather Petalwing | 112 (16%) | `medium` | Deals no damage at all — costs a 3-second group disorient |
| Virid Grovekeeper | 100 (15%) | `high` | 533k tank buster that paves the ground with slowing pools |
| Lasher | 99 (14%) | `low` | One force each, and a 2% slow that stacks per swing. Rated when Spore Spines did 1 damage a tick; it now reads 10k every 2 sec, stacking too, and the rating has not been re-reviewed |
| Radiant Spellsower | 98 (14%) | `medium` | Was `high` for the lasher-waking channel; overruled by RwlRwlRwlRwl — three kickable casts is a choice, not a scramble |
| Underbrush Stalker | 96 (14%) | `medium` | Bleed on a target of its choosing, not the tank |
| Luminous Thornmaw | 88 (13%) | `high` | Grievous Gash only ends at **full** health, and stacks |
| Leafy Grovecrawler | 70 (10%) | `medium` | Easy cast; the 291k death explosion is the real cost |
| Thorny Saptor | 65 (9%) | `medium` | Leaps to a player then cones from there at 145k a swing |
| Potatoad Matriarch | 60 (9%) | `medium` | Was `high`; the add spawn sits behind a 10-second window a group can simply beat |
| Spineshield Beetle | 39 (6%) | `low` | One force, but a 500k shield and 291k on death — arguably `medium` on cost alone |

Only one mob in the dungeon now carries `high` on a body that is not either a quarter or more
of the forces or a tank buster: Luminous Thornmaw, on a debuff that will not fall off below
full health. That threshold used to read "30%+", which was the same set of mobs against 655
forces; MDT 6.2.10 raised the dungeon to 686 and pushed the Lightgorged Lasher from 30% to 29%
without changing a thing about the mob. MDT 6.2.16 then put it back at 30% from the other end,
giving the mob a twenty-ninth placement against an unchanged 686. A share is a ratio, and both
halves of it move.

**Bosses** (Meittik, Kezkitt, Lekshi, Lightwarden Ruia, Ziekket, Ikuzz) carry no `threat`,
per the Altar of Fangs convention. Each is worth **0 forces**, as in Altar of Fangs and Ruby
Life Pools: boss kills contribute nothing to the count, and the 686 above is trash alone.

That was not true when this note was written. MDT 6.2.2 priced all six at 30 forces; **6.2.3
dropped every one of them to 0**, which is visible in `TheBlindingVale-6.2.2.lua` against
`TheBlindingVale-6.2.3.lua` under `scripts/__fixtures__/` and was reported at the time as six
`count changed 30 -> 0` findings in
[2026-08-18-6.2.2-to-6.2.3.md](../mdt-updates/2026-08-18-6.2.2-to-6.2.3.md). The boss cards
took the new figure in that same commit; this note did not, and went on claiming 30 through
the four re-extractions after it — 6.2.8, 6.2.9, 6.2.10 and 6.2.12 — none of which touched the
figure, and none of which re-read the sentence. A finding applied to the cards is not applied
to the notes.

Least confident calls: **Spineshield Beetle** (`low` by forces, `medium` by what it costs to
kill) and **Lightfeather Petalwing** (a cast that does zero damage but takes the group out of
the fight for 3 seconds).

## The dungeon-wide mechanic

**Lightwarden's Blight** (`1242200`) sits on six different mobs: Sporeblight Belcher,
Lightfeather Petalwing, Luminous Thornmaw, Leafy Grovecrawler, Thorny Saptor and Spineshield
Beetle. *"Upon death the light-infused creature explodes, inflicting 290947 Holy damage to
nearby players and creating a pool of Blight Resin."* Its other id, `1242180`, carries no
tooltip, and MDT lists it on Lightwarden Ruia alone.

Lightwarden Ruia is its source — his **Blight Propagation** channels it into nearby allies.
Every affected card says so; it is the single most repeated fact in the dungeon and probably
belongs in the `_dungeon.md` route plan once one exists.

## Open questions

1. **The Trinity as one entry or three.** Meittik, Kezkitt and Lekshi share all damage taken
   (`Thicket's Trinity`) and Method lists them as a single boss, "Lightblossom Trinity". They
   are three cards here because MDT holds three NPCs. Each card cross-links the other two, but
   if the codex ever wants a combined view this is the case that asks for it.

2. **`role: add` and the grey ring**, again — seven entries here.

## Where the sources disagree

| Ability | MDT | Method | Card follows |
| --- | --- | --- | --- |
| **Bullet Seeds** (Overgrown Hydra) | no directional field | "Frontal" | Both — MDT has no way to express a frontal, so Method fills the gap. Named as Method's reading in the card. |
| **Hunting Leap** (Thorny Saptor) | no directional field | "Frontal, Stop" | Same. The tooltip's "attacks in a cone" backs Method up. |
| **Thornblade**, **Grievous Gash**, **Grievous Thrash**, **Thornspike**, **Incise** | `dispel: bleed` | "Special (Stoneform)" | They agree — Stoneform clears bleeds. Unusually, the two sources line up perfectly all through this dungeon. |

## Data gap — read before writing anything else here

**MDT carries no CC data for The Blinding Vale**: all 26 mobs have an empty `cc` array. The
same is true of every Midnight dungeon (mdtIndex 160–164: Murder Row, Den of Nal'orakk, The
Blinding Vale, Voidscar Arena, Altar of Fangs). It is missing data, **not** 152 mobs immune to
crowd control.

No card in this dungeon claims anything about CC, and none should until MDT fills it in.
A background task is open to stop the app rendering "Immune to every CC listed by MDT." in
that situation.

## Written from

- `src/data/generated/the-blinding-vale.json` — forces, placements, `interruptible` and
  `dispel` flags. Every spell ID in every card was checked against it.
- `src/data/generated/spells.json` — names, cast times, ranges, damage figures.
- `https://www.method.gg/guides/dungeons/the-blinding-vale/ability-tracker` — frontal / tank
  buster / avoidable classification and the "Tough" marker.

Method's "Tough" mobs: Underbrush Stalker, Virid Grovekeeper, Sporeblight Belcher, Leafy
Grovecrawler, Overgrown Hydra, Luminous Thornmaw, Potatoad Matriarch. Two of the heaviest —
Lightgorged Lasher and Radiant Spellsower — are *not* marked Tough by Method but are proposed
`high` here, on the strength of the minute-long pack buff and the lasher-waking channel
respectively. That is a deliberate disagreement, not an oversight.
