// ABOUTME: A dungeon's mobs by npc id: MDT lists one id several times when its units differ.
// ABOUTME: Shared by the app and by the scripts that read or write cards, which plain node loads it for.

import type { Enemy } from './types'

/** Every entry MDT lists under each npc id, in MDT's order. */
export function entriesByNpc(enemies: Enemy[]): Map<number, Enemy[]> {
  const entries = new Map<number, Enemy[]>()
  for (const enemy of enemies) {
    const listed = entries.get(enemy.id)
    if (listed) listed.push(enemy)
    else entries.set(enemy.id, [enemy])
  }
  return entries
}

/**
 * One mob per npc id: what a card, a search hit or a briefing row stands for.
 *
 * MDT lists The Stonecore's Millhouse Manastorm three times, as Frost, Fire and Arcane, each with
 * its spells and its forces. Its one card covers all three, so the mob holds the spells of every
 * entry. Everything else is the first entry's: read the entry itself for its forces.
 */
export function mobsByNpc(enemies: Enemy[]): Map<number, Enemy> {
  const mobs = new Map<number, Enemy>()
  for (const [id, [first, ...others]] of entriesByNpc(enemies)) {
    if (!others.length) {
      mobs.set(id, first)
      continue
    }
    const known = new Set<number>()
    const spells = [first, ...others]
      .flatMap((entry) => entry.spells)
      .filter((spell) => !known.has(spell.id) && known.add(spell.id))
    mobs.set(id, { ...first, spells })
  }
  return mobs
}
