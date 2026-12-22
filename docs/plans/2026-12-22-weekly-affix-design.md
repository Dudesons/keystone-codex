# The week's affix from +7 to +9 — design

**Goal:** a health and a damage read at +7, +8 or +9 count the affix that is active that week, and the rules
of a key are written in one file.

Damien asked on 2026-12-22 whether the scaling counts the affixes, and approved this design the same day.

## What the game does

Read on 2026-12-22, on the live client (12.1.7.71586) and on the test realm (12.2.0.71569), which agree. The
sources are wago.tools' `MythicPlusSeasonTrackedAffix` table for the affixes of a season, their own texts for
what each adds, and the client's `challengemodehealth.txt` and `challengemodedamage.txt` for the growth.

| Level | Active | Effect on an enemy's health and damage |
| --- | --- | --- |
| +2 to +5 | Lindormi's Guidance | −5 % on the mobs it marks |
| +5 to +11 | Xal'atath's Bargain | an event during the fight, which the site leaves out |
| +7 to +9 | Fortified **or** Tyrannical, alternating weekly | see below |
| from +10 | Fortified **and** Tyrannical | see below |
| from +12 | Xal'atath's Guile, in place of the Bargain | none: 15 seconds off the timer for a death |

Fortified gives a mob 20 % more health and 20 % more damage. Tyrannical gives a boss 25 % more health and 15 %
more damage. Xal'atath's Guile raised both until patch 11.1.0, and no longer does.

MDT applies neither below +10: "fort and tyr are always present in 10 and above, we don't really care for
lower levels" (`MythicDungeonTools.lua`). The site followed it, so at +7 to +9 a mob's health read 17 %
too low in a Fortified week, and a boss's 20 % too low in a Tyrannical one.

## Decisions

- **The reader says which week it is.** Nothing the site reads names the week's affix. A select beside the
  key level offers Fortified and Tyrannical, at +7, +8 and +9 only: anywhere else the answer changes nothing.
- **It starts on Fortified, and the browser remembers the pick**, as it does the language. The overview tab
  and every dungeon mount a page of their own, and the week is the same on all of them.
- **The affix never enters the route.** MDT stores none, so a link, an export and a session carry the level
  alone, and two readers of one session may read different weeks.
- **`src/lib/keyRules.ts` holds every rule**: the levels where the affixes start, what each adds to health and
  to damage, and the growth per level. `health.ts` keeps MDT's roundings and `damage.ts` the reading of a text.
- **One set of rules, not one per season.** Season 3's on the test realm are Season 2's. When a season differs,
  that file is where it gets an entry.
- **MDT's curve stays.** It is 7 % a level where the game's is 8 % from +3, so it reads 7 % high at +2, 2 % at +7
  and 0.7 % low from +10. Keeping it is what makes a health equal MDT's, everywhere but at +7 to +9.
- **Lindormi's Guidance is left out**: it depends on which mobs it marks, and takes 5 %.
