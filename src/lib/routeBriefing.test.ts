// ABOUTME: Tests a route's briefing on a route MDT exported, against the real dungeon data and cards.
// ABOUTME: Landmarks are pulls of that export; only a mob with no card is built by hand.

import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup, registerDungeon } from './data'
import { luaToRoute, nextColor, type Route } from './mdt/route'
import { decodeMdtString } from './mdt/string'
import { pullMobs, routeBriefing } from './routeBriefing'
import type { Enemy } from './types'

/**
 * `real-export.txt` is a route of Altar of Fangs, fifteen pulls long. Its landmarks:
 *
 * - Pull 1 holds five mobs: Primal Serpent ×3 and Ritual Chieftain ×1 (`high`), Ravenous Descendant
 *   ×9 and Twinfang Harrower ×1 (`medium`), Venom Leech ×3 (`low`).
 * - Pull 6 names two High Evolutionists, and one of the two clones is not in the dungeon's data.
 *   Its Bloodletters are `low` and carry no `prio: 1` spell.
 * - Pull 9 holds a boss, The Writhing Coil, and two MDT entries both named Uncoiled Writhe.
 * - Pull 15 holds a boss, Zul'jan, and Ritual Snake, which no card rates.
 */
const SLUG = 'altar-of-fangs'
const NALORAKK = 'den-of-nalorakk'
const HIGH_EVOLUTIONIST = 261557

const exported = fs.readFileSync(path.join(__dirname, 'mdt', '__fixtures__', 'real-export.txt'), 'utf8').trim()
const route = luaToRoute(decodeMdtString(exported).table)

beforeAll(() =>
  Promise.all([SLUG, NALORAKK].flatMap((slug) => [loadDungeon(slug, 'en'), loadDungeon(slug, 'fr')])),
)

const lookup = () => getLookup(SLUG)!
const briefing = (locale: 'en' | 'fr' = 'en') => routeBriefing(route, SLUG, lookup(), locale)
const names = (pull: { mobs: { name: string }[] }) => pull.mobs.map((mob) => mob.name)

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

describe('routeBriefing', () => {
  it('gives one entry per pull, in route order, with the pull’s colour', () => {
    const pulls = briefing()
    expect(pulls.map((pull) => pull.index)).toEqual(route.pulls.map((_, i) => i))
    expect(pulls[0].color).toBe('#ff3eff')
  })

  it('counts the units of each mob', () => {
    expect(briefing()[0].mobs.map((mob) => [mob.name, mob.n])).toEqual([
      ['Primal Serpent', 3],
      ['Ritual Chieftain', 1],
      ['Ravenous Descendant', 9],
      ['Twinfang Harrower', 1],
      ['Venom Leech', 3],
    ])
  })

  it('orders a pull by threat, then by name', () => {
    expect(briefing()[0].mobs.map((mob) => mob.threat)).toEqual(['high', 'high', 'medium', 'medium', 'low'])
  })

  it('lists a low mob, with its chips when it has a prio-1 spell and none when it has not', () => {
    const leech = briefing()[0].mobs.find((mob) => mob.name === 'Venom Leech')!
    expect(leech.threat).toBe('low')
    expect(leech.spells.length).toBeGreaterThan(0)

    const bloodletter = briefing()[5].mobs.find((mob) => mob.name === 'Bloodletter')!
    expect(bloodletter.threat).toBe('low')
    expect(bloodletter.n).toBe(5)
    expect(bloodletter.spells).toEqual([])
  })

  it('lists a mob no card rates, after the rated ones and after the boss', () => {
    const last = briefing()[14]
    expect(names(last)).toEqual(["Zul'jan", 'Ritual Snake'])
    expect(last.mobs.map((mob) => mob.rank)).toEqual(['boss', undefined])
    // A card that leaves `threat:` empty reads as null, and a missing key as undefined: neither is a rating.
    expect(last.mobs.every((mob) => !mob.threat)).toBe(true)
  })

  it('puts a boss first, whatever the threat of the mobs beside it', () => {
    const coil = briefing()[8]
    expect(coil.mobs[0].name).toBe('The Writhing Coil')
    expect(coil.mobs[0].rank).toBe('boss')
    expect(coil.mobs[0].trapHtml).toBeTruthy()
  })

  it('gives each MDT entry a row of its own, in MDT’s order when two share a name', () => {
    // Pull 9 names the two entries in MDT's order: reversed, only the tie-break can restore it.
    const reversed = { ...route.pulls[8], clones: [...route.pulls[8].clones].reverse() }
    const [pull] = routeBriefing({ ...route, pulls: [reversed] }, SLUG, lookup(), 'en')
    const writhes = pull.mobs.filter((mob) => mob.name === 'Uncoiled Writhe')
    expect(writhes).toHaveLength(2)
    expect(writhes[0].npcId).not.toBe(writhes[1].npcId)
    expect(writhes[0].mdtIdx).toBeLessThan(writhes[1].mdtIdx)
  })

  it('counts only the clones the data knows', () => {
    const evolutionist = briefing()[5].mobs.find((mob) => mob.npcId === HIGH_EVOLUTIONIST)!
    expect(evolutionist.n).toBe(1)
  })

  it('keeps an empty pull, with no mob', () => {
    const withEmpty: Route = { ...route, pulls: [...route.pulls, { color: nextColor(15), clones: [] }] }
    const pulls = routeBriefing(withEmpty, SLUG, lookup(), 'en')
    expect(pulls).toHaveLength(16)
    expect(pulls[15]).toEqual({ index: 15, color: `#${nextColor(15)}`, mobs: [] })
  })

  it('names the mobs in the reader’s language, and orders them by those names', () => {
    // "Chef du rituel" sorts before "Serpent primordial": the two `high` mobs swap places.
    expect(names(briefing('fr')[0])).toEqual([
      'Chef du rituel',
      'Serpent primordial',
      'Descendant vorace',
      'Persécuteur crochet-double',
      'Sangsue venimeuse',
    ])
  })

  it('takes a mob’s rank from its card, not from MDT’s flag', () => {
    // MDT flags both as bosses; the Echo's card ranks it a miniboss.
    const den = getLookup(NALORAKK)!
    const nalorakk = den.enemyById.get(246404)!
    const echo = den.enemyById.get(247301)!
    expect(echo.isBoss).toBe(true)
    const clones = [nalorakk, echo].map((e) => ({ enemyIdx: e.mdtIdx, cloneIdx: e.clones[0].mdtIdx }))
    const [pull] = routeBriefing(
      { ...route, slug: NALORAKK, mdtIndex: den.dungeon.mdtIndex, pulls: [{ color: nextColor(0), clones }] },
      NALORAKK,
      den,
      'en',
    )
    expect(pull.mobs.map((mob) => [mob.name, mob.rank])).toEqual([
      ['Nalorakk', 'boss'],
      ['Echo of Nalorakk', 'miniboss'],
    ])
  })

  it('lists a mob with no card, with its MDT name and no chip', () => {
    // Every mob of the committed dungeons has a card, so this one is added to a copy of the real dungeon.
    const cardless: Enemy = {
      mdtIdx: Math.max(...lookup().dungeon.enemies.map((e) => e.mdtIdx)) + 1,
      id: 888_137,
      name: 'Mob with no card',
      count: 4,
      health: 1000,
      level: 80,
      scale: 1,
      cc: [],
      spells: [{ id: 999_777 }],
      clones: [{ mdtIdx: 1, x: 0, y: 0, g: null, sublevel: 1 }],
    }
    registerDungeon({ ...lookup().dungeon, slug: 'with-a-cardless-mob', enemies: [...lookup().dungeon.enemies, cardless] })
    const [pull] = routeBriefing(
      { ...route, pulls: [{ color: nextColor(0), clones: [...route.pulls[0].clones, { enemyIdx: cardless.mdtIdx, cloneIdx: 1 }] }] },
      SLUG,
      getLookup('with-a-cardless-mob')!,
      'en',
    )
    expect(pull.mobs).toHaveLength(6)
    // Unrated, so last.
    expect(pull.mobs[5]).toEqual({
      npcId: 888_137,
      name: 'Mob with no card',
      displayId: undefined,
      threat: undefined,
      role: undefined,
      rank: undefined,
      trapHtml: undefined,
      spells: [],
      n: 1,
      mdtIdx: cardless.mdtIdx,
    })
  })
})
