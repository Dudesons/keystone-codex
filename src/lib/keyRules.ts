// ABOUTME: What a key does to a mob's health and damage: its growth per level, Fortified and Tyrannical.
// ABOUTME: Pure, and the one place these numbers are written: a season that changes one changes it here.

/** The two affixes that strengthen enemies: Fortified the mobs, Tyrannical the bosses. */
export type WeeklyAffix = 'fortified' | 'tyrannical'

/** The key a health or a damage is worked out for. */
export interface Keystone {
  level: number
  /** The one active this week, which only decides anything where `hasWeeklyAffix` says so. */
  affix: WeeklyAffix
}

/** From here one of the two is active, and they alternate every week. */
const WEEKLY_AFFIX_LEVEL = 7
/** From here both are. */
const BOTH_AFFIXES_LEVEL = 10

/**
 * What each multiplies by, as the game's own affix texts give it. The other affixes are left out:
 * Lindormi's Guidance weakens only the mobs it marks, up to +5, and Xal'atath's Guile, from +12, only
 * takes time off for a death. Midnight's Seasons 2 and 3 share all of this:
 * docs/plans/2026-12-22-weekly-affix-design.md.
 */
const AFFIXES: Record<WeeklyAffix, { health: number; damage: number }> = {
  fortified: { health: 1.2, damage: 1.2 },
  tyrannical: { health: 1.25, damage: 1.15 },
}

/** Whether the week decides what is active at `level`. */
export const hasWeeklyAffix = (level: number): boolean =>
  level >= WEEKLY_AFFIX_LEVEL && level < BOTH_AFFIXES_LEVEL

/** What Fortified gives a mob, or Tyrannical a boss, in this key: 1 when it is not active. */
export function affixMultiplier({ level, affix }: Keystone, boss: boolean, stat: 'health' | 'damage'): number {
  const own: WeeklyAffix = boss ? 'tyrannical' : 'fortified'
  const active = level >= BOTH_AFFIXES_LEVEL || (hasWeeklyAffix(level) && affix === own)
  return active ? AFFIXES[own][stat] : 1
}

/**
 * What a Mythic 0's number grows by at `level`, `affix` being what Fortified or Tyrannical adds to
 * it. The curve is MDT's, 7 % a level up to +10 and 10 % after. Against the game's own table it reads
 * 7 % high at +2, 2 % at +7 and 0.7 % low from +10. It is kept so that a health reads the same in both.
 */
export const keyScaling = (level: number, affix: number): number =>
  affix * 1.07 ** Math.min(level - 1, 9) * 1.1 ** Math.max(0, level - 10)
