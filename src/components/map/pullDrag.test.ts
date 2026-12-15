// ABOUTME: Tests which pull number a press catches and which pull a carried number aims at.
// ABOUTME: The last block runs on real packs, outlined the way the route page outlines a pull.

import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from '../../lib/codex'
import { getLookup } from '../../lib/data'
import { convexHull, expandPolygon, PULL_OUTLINE_PADDING, toPixels, type Point } from '../../lib/geometry'
import type { PullShape } from './DungeonMap'
import { NUMBER_RADIUS, numberAt, pullAimedAt } from './pullDrag'

/** A pull outlined by a square of side `2 * half` around its number. */
const square = (id: string, x: number, y: number, half: number): PullShape => ({
  id,
  index: 0,
  color: '#ff3eff',
  center: { x, y },
  count: 3,
  hull: [
    { x: x - half, y: y - half },
    { x: x + half, y: y - half },
    { x: x + half, y: y + half },
    { x: x - half, y: y + half },
  ],
})

/** A pull of one mob: its outline is the mob's own place. */
const alone = (id: string, x: number, y: number): PullShape => ({ ...square(id, x, y, 0), count: 1, hull: [{ x, y }] })

const idOf = (shape: PullShape | undefined) => shape?.id

describe('numberAt', () => {
  const pair = [square('a', 100, 100, 60), square('b', 130, 100, 60)]

  it('catches the number whose disc holds the point', () => {
    expect(idOf(numberAt(pair, { x: 100, y: 100 - NUMBER_RADIUS }))).toBe('a')
    expect(numberAt(pair, { x: 100, y: 100 - NUMBER_RADIUS - 1 })).toBeUndefined()
  })

  it('catches the nearest of two that both hold it', () => {
    expect(idOf(numberAt(pair, { x: 113, y: 100 }))).toBe('a')
    expect(idOf(numberAt(pair, { x: 117, y: 100 }))).toBe('b')
  })

  it('catches the one drawn over the other when neither is nearer', () => {
    expect(idOf(numberAt(pair, { x: 115, y: 100 }))).toBe('b')
  })

  it('reaches further for a finger', () => {
    expect(idOf(numberAt(pair, { x: 40, y: 100 }, 60))).toBe('a')
  })
})

describe('pullAimedAt', () => {
  const carried = square('carried', 100, 100, 60)

  it('aims at a number before the outline that holds it', () => {
    const around = square('around', 500, 500, 200)
    const within = square('within', 600, 500, 150)
    expect(idOf(pullAimedAt([carried, within, around], carried, { x: 500, y: 510 }))).toBe('around')
  })

  it('aims at the smaller of two outlines that hold the point, whichever is drawn last', () => {
    const large = square('large', 500, 500, 200)
    const small = square('small', 560, 500, 80)
    const at = { x: 600, y: 560 }
    expect(idOf(pullAimedAt([carried, large, small], carried, at))).toBe('small')
    expect(idOf(pullAimedAt([carried, small, large], carried, at))).toBe('small')
  })

  it('aims at nothing outside every outline', () => {
    expect(pullAimedAt([carried, square('b', 500, 500, 60)], carried, { x: 561, y: 500 })).toBeUndefined()
  })

  it('aims at a pull of one mob within the distance every outline keeps from its mobs', () => {
    const boss = alone('boss', 500, 500)
    expect(idOf(pullAimedAt([carried, boss], carried, { x: 500 + PULL_OUTLINE_PADDING, y: 500 }))).toBe('boss')
    expect(pullAimedAt([carried, boss], carried, { x: 501 + PULL_OUTLINE_PADDING, y: 500 })).toBeUndefined()
  })

  it('aims at a pull of several mobs that share one spot as at a pull of one', () => {
    const stacked = { ...alone('stacked', 500, 500), count: 2, hull: expandPolygon([{ x: 500, y: 500 }, { x: 500, y: 500 }], 40) }
    expect(idOf(pullAimedAt([carried, stacked], carried, { x: 530, y: 500 }))).toBe('stacked')
    expect(pullAimedAt([carried, stacked], carried, { x: 900, y: 900 })).toBeUndefined()
  })

  it('never aims at the pull it carries', () => {
    expect(pullAimedAt([carried], carried, { x: 140, y: 140 })).toBeUndefined()
  })

  it('aims at nothing until the number has left its place, even inside another outline', () => {
    const around = square('around', 130, 100, 200)
    expect(pullAimedAt([carried, around], carried, { x: 100 + NUMBER_RADIUS, y: 100 })).toBeUndefined()
    expect(idOf(pullAimedAt([carried, around], carried, { x: 101 + NUMBER_RADIUS, y: 100 }))).toBe('around')
    // A finger's reach is its own measure of having left it.
    expect(pullAimedAt([carried, around], carried, { x: 150, y: 150 }, 80)).toBeUndefined()
  })
})

describe('pullAimedAt, on real packs', () => {
  const SLUG = 'altar-of-fangs'
  beforeAll(() => loadDungeon(SLUG, 'en'))

  it('aims at a pack from every one of its mobs', () => {
    const { packs, cloneByKey } = getLookup(SLUG)!
    const pulls = [...packs.values()].map((pack): PullShape & { mobs: Point[] } => {
      const mobs = pack.members.map(({ enemyIdx, cloneIdx }) => {
        const { clone } = cloneByKey.get(`${enemyIdx}:${cloneIdx}`)!
        return toPixels(clone.x, clone.y)
      })
      return {
        id: String(pack.g),
        index: pack.g,
        color: '#ff3eff',
        hull: expandPolygon(convexHull(mobs), PULL_OUTLINE_PADDING),
        center: {
          x: mobs.reduce((sum, p) => sum + p.x, 0) / mobs.length,
          y: mobs.reduce((sum, p) => sum + p.y, 0) / mobs.length,
        },
        count: mobs.length,
        mobs,
      }
    })
    expect(pulls.length).toBeGreaterThan(20)
    const faraway = square('carried', -1000, -1000, 10)
    for (const pull of pulls) {
      for (const mob of pull.mobs) {
        expect(idOf(pullAimedAt([faraway, pull], faraway, mob))).toBe(pull.id)
      }
    }
  })
})
