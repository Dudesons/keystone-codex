// ABOUTME: A route read pull by pull: the distinct mobs of a pull with their unit count.
// ABOUTME: Pure derivation over the route and the dungeon's data, no React.

import { cloneKey, type DungeonLookup } from './data'
import type { Pull } from './mdt/route'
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
