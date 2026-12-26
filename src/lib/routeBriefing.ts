// ABOUTME: A route read pull by pull: each pull's distinct mobs with their unit count, and what
// ABOUTME: the cards say about each. Pure derivation, no React: the route's briefing page draws it.

import { cloneKey, type DungeonLookup } from './data'
import { byThreatThenName, highlightMob, type HighlightMob } from './highlights'
import type { Locale } from './i18n/locales'
import { toCssColor, type Pull, type Route } from './mdt/route'
import type { Enemy } from './types'

/**
 * Distinct mobs of a pull with their unit count, the entry worth the most forces in the pull first.
 *
 * A mob here is an MDT enemy entry, not an npc id: MDT lists an npc id several times when its units
 * cast different spells, and each entry counts on its own. A clone the dungeon's data does not know
 * is skipped: a route written for another release of MDT can name one.
 */
export function pullMobs(pull: Pull, lookup: DungeonLookup): { enemy: Enemy; n: number }[] {
  const counts = new Map<Enemy, { enemy: Enemy; n: number }>()
  for (const ref of pull.clones) {
    const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
    if (!entry) continue
    const hit = counts.get(entry.enemy)
    if (hit) hit.n++
    else counts.set(entry.enemy, { enemy: entry.enemy, n: 1 })
  }
  return [...counts.values()].sort((a, b) => b.enemy.count * b.n - a.enemy.count * a.n)
}

/** A row of a pull's briefing: what the Overview's row holds, for one MDT enemy entry of the pull. */
export interface BriefingMob extends HighlightMob {
  /** How many units of this entry the pull holds. */
  n: number
  /** The MDT enemy entry, which tells apart two entries of one npc id. */
  mdtIdx: number
}

export interface PullBriefing {
  /** The pull's place in the route, from zero. */
  index: number
  /** The pull's colour, as CSS. */
  color: string
  /** Every mob of the pull: bosses first, then by threat, then by name in the reader's language. */
  mobs: BriefingMob[]
}

/**
 * A route's briefing: one entry per pull, in route order, an empty pull included.
 *
 * A pull is a census where the Overview is a shortlist: a `low` mob, an unrated one and a mob with
 * no `prio: 1` spell each have a row, and so has a mob with no card at all.
 */
export function routeBriefing(route: Route, slug: string, lookup: DungeonLookup, locale: Locale): PullBriefing[] {
  const bossesFirst = (mob: BriefingMob) => (mob.rank === 'boss' ? 0 : 1)
  return route.pulls.map((pull, index) => ({
    index,
    color: toCssColor(pull.color),
    mobs: pullMobs(pull, lookup)
      .map(({ enemy, n }) => ({ ...highlightMob(slug, enemy, locale), n, mdtIdx: enemy.mdtIdx }))
      .sort(
        (a, b) =>
          bossesFirst(a) - bossesFirst(b) ||
          byThreatThenName(locale)(a, b) ||
          // Two entries can share a threat and a name (one npc id listed twice, or two npc ids named
          // alike): MDT's order settles it.
          a.mdtIdx - b.mdtIdx,
      ),
  }))
}
