// ABOUTME: A mob's health at a key level, as MDT computes it, and the key level a route carries.
// ABOUTME: Pure: MDT's formula and both its roundings, transcribed from the addon source.

import { cloneKey, type DungeonLookup } from './data'
import type { CloneRef, Enemy } from './types'

/** MDT's stepper runs from +1 to +35 (`Modules/Sidebar.lua:9`). */
export const MIN_KEY_LEVEL = 1
export const MAX_KEY_LEVEL = 35
/** The level MDT starts a reader at (`Core/SavedVariables.lua:20`), and ours for a route that names none. */
export const DEFAULT_KEY_LEVEL = 10

const FORTIFIED = 1.2
const TYRANNICAL = 1.25
const SCALING_NORMAL = 1.07
/** MDT's comment names this one "Xalatath's Guile". */
const SCALING_EXTRA = 1.1
const EXTRA_SCALING_LEVEL = 11

/** What a Mythic 0's number grows by at `level`, `affix` being what Fortified or Tyrannical adds to it. */
export const keyScaling = (level: number, affix: number): number =>
  affix *
  SCALING_NORMAL ** Math.min(level - 1, EXTRA_SCALING_LEVEL - 2) *
  SCALING_EXTRA ** Math.max(0, level - EXTRA_SCALING_LEVEL + 1)

/**
 * `MDT:CalculateEnemyHealth`'s multiplier (`MythicDungeonTools.lua:113-145`), transcribed:
 *
 *     mult = 1
 *     if level >= 10 then
 *       if not boss and (fortified and not ignoreFortified) then mult = mult * 1.2 end
 *       if boss and tyrannical then mult = mult * 1.25 end
 *     end
 *     scaling = mult * 1.07 ^ min(level - 1, 9) * 1.1 ^ max(0, level - 10)
 *     return round(scaling, 2)
 *
 * MDT holds Fortified and Tyrannical always on from +10. Over +1 to +35 and every combination of
 * the flags, the unrounded multiplier never comes nearer than 9.35e-6 to a rounding boundary
 * (at +19 with `ignoreFortified`), far more than any last-bit difference between JavaScript's
 * `**` and C's `pow`, so `toFixed(2)` rounds as MDT's `%.2f` does.
 */
export function healthMultiplier(level: number, boss: boolean, ignoreFortified = false): number {
  let mult = 1
  if (level >= 10) {
    if (!boss && !ignoreFortified) mult *= FORTIFIED
    if (boss) mult *= TYRANNICAL
  }
  return Number(keyScaling(level, mult).toFixed(2))
}

/**
 * Rounds to the nearest integer, an exact half to the even neighbour.
 *
 * MDT rounds with `("%.0f"):format(x)`, which hands a tie to the C runtime, and in the game
 * client that rounds half to even: `/run print(("%.0f"):format(4.5), ("%.0f"):format(7.5),
 * ("%.0f"):format(2.5))` prints `4 8 2` (measured 2026-12-14). The ties are real: at +7 the
 * multiplier is exactly 1.5, and most base healths are odd. `Math.round` and `toFixed(0)` both
 * round them up.
 */
function roundHalfEven(x: number): number {
  const floor = Math.floor(x)
  const fraction = x - floor
  if (fraction > 0.5) return floor + 1
  if (fraction < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

/**
 * One unit's health at `level`, as MDT shows it.
 *
 * Tyrannical follows MDT's own `isBoss`, not the card's `rank`. This reproduces a number MDT
 * computes from that flag, and decides nothing about how the mob is shown; AGENTS.md records it,
 * beside `typicalScore`'s median, among MDT's numbers that keep MDT's flag.
 */
export function enemyHealth(enemy: Enemy, level: number): number {
  return roundHalfEven(
    healthMultiplier(level, enemy.isBoss === true, enemy.ignoreFortified === true) * enemy.health,
  )
}

/**
 * A pull's health at `level`: each unit's, rounded, then summed, as `MDT:SumCurrentPullHealth`
 * does (`Modules/Pulls.lua:46-65`). A clone the dungeon does not hold counts for nothing, as
 * MDT's `IsCloneIncluded` has it.
 */
export function pullHealth(clones: CloneRef[], lookup: DungeonLookup, level: number): number {
  let total = 0
  for (const ref of clones) {
    const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
    if (entry) total += enemyHealth(entry.enemy, level)
  }
  return total
}

/**
 * The level a route's `difficulty` puts on screen: an integer from +1 to +35 as it is; anything
 * else (absent, out of range, fractional) gives `DEFAULT_KEY_LEVEL`. The route's own value is
 * left alone, so an import re-exports the `difficulty` it came with.
 */
export function keyLevel(difficulty: number | undefined): number {
  return difficulty !== undefined &&
    Number.isInteger(difficulty) &&
    difficulty >= MIN_KEY_LEVEL &&
    difficulty <= MAX_KEY_LEVEL
    ? difficulty
    : DEFAULT_KEY_LEVEL
}
