// ABOUTME: A real dungeon whose first trash mob MDT lists a second time, under the same npc id.
// ABOUTME: Built from committed data, so its tests outlast the season whose dungeon has such a mob.

import type { Dungeon, Enemy } from '../lib/types'

/** No game spell has this id: only the second entry casts it. */
export const SECOND_ENTRY_SPELL = 999_000_001

/**
 * The shape The Stonecore's Millhouse Manastorm has: one npc id, and for each entry a name, a forces
 * count, spells and a pack of its own.
 */
export function listedTwice(dungeon: Dungeon): { dungeon: Dungeon; first: Enemy; second: Enemy } {
  const first = dungeon.enemies.find((e) => !e.isBoss && e.spells.length > 0)!
  const packs = dungeon.enemies.flatMap((e) => e.clones.map((c) => c.g ?? 0))
  const second: Enemy = {
    ...first,
    mdtIdx: Math.max(...dungeon.enemies.map((e) => e.mdtIdx)) + 1,
    name: `${first.name} (Fire)`,
    count: first.count + 40,
    spells: [{ id: SECOND_ENTRY_SPELL, interruptible: true }],
    clones: [{ ...first.clones[0], mdtIdx: 1, g: Math.max(...packs) + 1 }],
  }
  return { dungeon: { ...dungeon, enemies: [...dungeon.enemies, second] }, first, second }
}
