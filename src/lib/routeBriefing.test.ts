// ABOUTME: Tests a route's briefing on a route MDT exported, against the real dungeon data and cards.
// ABOUTME: Landmarks are pulls of that export; only a mob with no card is built by hand.

import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup } from './data'
import { luaToRoute, nextColor } from './mdt/route'
import { decodeMdtString } from './mdt/string'
import { pullMobs } from './routeBriefing'

/**
 * `real-export.txt` is a route of Altar of Fangs, fifteen pulls long. Its landmarks:
 *
 * - Pull 1 holds five mobs: Primal Serpent ×3 and Ritual Chieftain ×1 (`high`), Ravenous Descendant
 *   ×9 and Twinfang Harrower ×1 (`medium`), Venom Leech ×3 (`low`).
 * - Pull 6 names two High Evolutionists, and one of the two clones is not in the dungeon's data.
 */
const SLUG = 'altar-of-fangs'
const HIGH_EVOLUTIONIST = 261557

const exported = fs.readFileSync(path.join(__dirname, 'mdt', '__fixtures__', 'real-export.txt'), 'utf8').trim()
const route = luaToRoute(decodeMdtString(exported).table)

beforeAll(() => loadDungeon(SLUG, 'en'))

const lookup = () => getLookup(SLUG)!

describe('pullMobs', () => {
  it('counts the units of each mob of a pull', () => {
    const counted = pullMobs(route.pulls[0], lookup()).map(({ enemy, n }) => [enemy.name, n] as const)
    expect(new Map(counted)).toEqual(
      new Map([
        ['Primal Serpent', 3],
        ['Ravenous Descendant', 9],
        ['Twinfang Harrower', 1],
        ['Ritual Chieftain', 1],
        ['Venom Leech', 3],
      ]),
    )
  })

  it('puts the mob worth the most forces in the pull first', () => {
    const forces = pullMobs(route.pulls[0], lookup()).map(({ enemy, n }) => enemy.count * n)
    expect(forces).toEqual([...forces].sort((a, b) => b - a))
  })

  it('skips a clone the dungeon’s data does not know', () => {
    const evolutionist = lookup().enemyById.get(HIGH_EVOLUTIONIST)!
    const named = route.pulls[5].clones.filter((ref) => ref.enemyIdx === evolutionist.mdtIdx)
    expect(named).toHaveLength(2)
    const counted = pullMobs(route.pulls[5], lookup()).find(({ enemy }) => enemy === evolutionist)!
    expect(counted.n).toBe(1)
  })

  it('gives an empty pull no mob', () => {
    expect(pullMobs({ color: nextColor(0), clones: [] }, lookup())).toEqual([])
  })
})
