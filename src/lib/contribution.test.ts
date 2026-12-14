// ABOUTME: Tests what a mob contributes to a dungeon's forces, and MDT's colour for its score.
// ABOUTME: Anchored on two mobs whose numbers the game itself prints, not on our own output.

import { describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup } from './data'
import { contribution, scoreColor, typicalScore } from './contribution'
import type { Enemy } from './types'

// Awaited here rather than in a beforeAll: the lookup below is read while the file is collected.
await loadDungeon('murder-row', 'en')
await loadDungeon('ruby-life-pools', 'en')

const lookup = getLookup('murder-row')!
const { dungeon } = lookup
const byName = (name: string): Enemy => {
  const enemy = dungeon.enemies.find((e) => e.name === name)
  if (!enemy) throw new Error(`no mob named ${name} in ${dungeon.slug}`)
  return enemy
}

describe('contribution — against what MDT prints', () => {
  /**
   * Murder Row requires 655 forces, and MDT's tooltip for Bribed Captain reads
   * "Forces: 35 (5.34%)" and "Efficiency score: 4.5". These assertions exist to fail if the
   * extraction stops carrying the field the formula divides by, or if MDT changes the formula.
   *
   * **These two figures were last read from the game at MDT 6.2.3, where the dungeon required
   * 690 forces and they were 5.07% and 4.2.** MDT 6.2.8 moved the requirement to 655, and the
   * numbers here were recomputed from MDT's own published formula — the one transcribed in
   * `contribution.ts` — applied by hand to the raw `count`, `health` and `totalCount`, never by
   * running `contribution()`. Copying our own output in would have made this pass by
   * construction, which is the one thing it exists not to do. They are therefore *derived*
   * rather than *observed*: if you have the game open, check the tooltip and delete this
   * paragraph.
   */
  it('reproduces the share and the score MDT shows for Bribed Captain', () => {
    const c = contribution(byName('Bribed Captain'), dungeon)
    expect(c.count).toBe(35)
    expect(c.share.toFixed(2)).toBe('5.34')
    expect(c.score!.toFixed(1)).toBe('4.5')
  })

  it('separates two mobs of equal forces by their health', () => {
    const captain = contribution(byName('Bribed Captain'), dungeon)
    const golem = contribution(byName('Defiled Golem'), dungeon)
    expect(golem.count).toBe(captain.count)
    expect(golem.share).toBeCloseTo(captain.share, 9)
    // The golem has more health for the same forces, so it is the worse pull.
    expect(golem.score!.toFixed(1)).toBe('4.1')
    expect(golem.score!).toBeLessThan(captain.score!)
  })
})

describe('contribution — when a score would say nothing', () => {
  const dummy = (over: Partial<Enemy>): Enemy =>
    ({ name: 'x', id: 1, mdtIdx: 1, count: 10, health: 1_000_000, level: 80, scale: 1, cc: [], spells: [], clones: [], ...over }) as Enemy

  it('gives no score to a mob that grants no forces', () => {
    const c = contribution(dummy({ count: 0 }), dungeon)
    expect(c.count).toBe(0)
    expect(c.share).toBe(0)
    expect(c.score).toBeNull()
  })

  it('gives no score rather than an Infinity when health is missing', () => {
    const c = contribution(dummy({ health: 0 }), dungeon)
    expect(c.score).toBeNull()
    expect(c.share).toBeGreaterThan(0)
  })

  it('finds every zero-force mob the dungeon actually holds', () => {
    // Half of Murder Row gives nothing. This is the common case, not an edge case.
    const none = dungeon.enemies.filter((e) => contribution(e, dungeon).score === null)
    expect(none.length).toBeGreaterThan(10)
  })
})

describe('typicalScore — the median MDT rates a score against', () => {
  /**
   * A dungeon of 650 forces whose mobs all have 1,000,000 health, so that a mob's score is its
   * forces: 2.5 × (count / 650) × 13000 / (1,000,000 / 20000) = count.
   */
  const withScores = (...enemies: Partial<Enemy>[]) => ({
    ...dungeon,
    totalCount: 650,
    enemies: enemies.map((over, i) =>
      ({ name: `x${i}`, id: i + 1, mdtIdx: i + 1, count: 1, health: 1_000_000, level: 80, scale: 1, cc: [], spells: [], clones: [], ...over }) as Enemy,
    ),
  })

  it('takes the middle score of an odd count, whatever order the mobs come in', () => {
    expect(typicalScore(withScores({ count: 8 }, { count: 1 }, { count: 3 }))).toBeCloseTo(3, 9)
  })

  it('takes the mean of the two middle scores of an even count', () => {
    expect(typicalScore(withScores({ count: 8 }, { count: 1 }, { count: 5 }, { count: 3 }))).toBeCloseTo(4, 9)
  })

  it('leaves out bosses, and mobs with no forces or no health', () => {
    const typical = typicalScore(
      withScores({ count: 8 }, { count: 1 }, { count: 3 }, { count: 100, isBoss: true }, { count: 0 }, { count: 50, health: 0 }),
    )
    expect(typical).toBeCloseTo(3, 9)
  })

  it('is null when nothing is left to take a median of', () => {
    expect(typicalScore(withScores({ count: 100, isBoss: true }, { count: 0 }))).toBeNull()
    expect(typicalScore(withScores())).toBeNull()
  })

  /**
   * Hand-derived from `murder-row.json` with MDT's formula, never by running our code. Twenty
   * non-boss mobs give forces, so the median is the mean of the 10th and 11th scores: Felonious
   * Mage (7 forces, 2,854,064 health) at 2.433921 and Seductive Sayaad (6 forces, 2,270,279
   * health) at 2.622673.
   */
  it("is Murder Row's, as MDT computes it", () => {
    expect(typicalScore(dungeon)).toBeCloseTo(2.528297, 5)
  })

  /**
   * Ruby Life Pools is the one dungeon whose MDT bosses give forces: Defier Draghar,
   * Thunderhead, Flamegullet and High Channeler Ryvati, which its cards rank `miniboss`. MDT
   * leaves them out of its median, so we do too. The rank decides how a mob is shown, but this
   * is MDT's number. Hand-derived: ten mobs remain, and the 5th and 6th are Ashseer Flamelasher
   * at 2.314653 and Flashfrost Chillweaver at 2.829021. With the four in, it would be 3.233.
   */
  it("leaves out MDT's bosses even where a card ranks them miniboss", () => {
    const pools = getLookup('ruby-life-pools')!.dungeon
    expect(pools.enemies.some((e) => e.isBoss && e.count > 0)).toBe(true)
    expect(typicalScore(pools)).toBeCloseTo(2.571837, 5)
  })
})

describe("scoreColor — MDT's ratio scale against the dungeon's typical score", () => {
  it('is yellow at the typical score, green at twice it and red at half', () => {
    expect(scoreColor(2.5, 2.5)).toBe('#ffff00')
    expect(scoreColor(5, 2.5)).toBe('#00ff00')
    expect(scoreColor(1.25, 2.5)).toBe('#ff0000')
  })

  it('stays green above twice the typical score and red below half', () => {
    expect(scoreColor(10, 2.5)).toBe('#00ff00')
    expect(scoreColor(0.25, 2.5)).toBe('#ff0000')
  })

  /**
   * Worked by hand. 3 against 4: 0.5 + 0.5 × log2(0.75) = 0.292481, so red is full and green is
   * 2 × 0.292481 × 255 = 149.17, byte 0x95. 7 against 4: 0.5 + 0.5 × log2(1.75) = 0.903677,
   * so green is full and red is 2 × (1 − 0.903677) × 255 = 49.12, byte 0x31. Both bytes come out
   * the same whether a channel is rounded or truncated.
   */
  it('lands between the bounds where MDT lands', () => {
    expect(scoreColor(3, 4)).toBe('#ff9500')
    expect(scoreColor(7, 4)).toBe('#31ff00')
  })

  it('is red for a score of zero or below, which has no logarithm', () => {
    expect(scoreColor(0, 4)).toBe('#ff0000')
    expect(scoreColor(-1, 4)).toBe('#ff0000')
  })

  /**
   * Bribed Captain scores 4.462187 against Murder Row's typical 2.528297:
   * 0.5 + 0.5 × log2(1.764902) = 0.909793, so red is 2 × 0.090207 × 255 = 46.01, byte 0x2e.
   * A fixed scale of ten painted it #ffe400, yellow, where MDT paints it nearly green.
   */
  it('paints Bribed Captain the colour MDT does', () => {
    const { score } = contribution(byName('Bribed Captain'), dungeon)
    expect(scoreColor(score!, typicalScore(dungeon))).toBe('#2eff00')
  })
})

describe("scoreColor — MDT's fallback for a dungeon with no typical score", () => {
  // MDT's ramp, whose channels do not saturate together, over a fixed scale of ten.
  it('is red at zero', () => {
    expect(scoreColor(0, null)).toBe('#ff0000')
  })

  it('is yellow at five, where green saturates but red has not yet vanished', () => {
    expect(scoreColor(5, null)).toBe('#ffff00')
  })

  it('is green at ten, and stays green above it', () => {
    expect(scoreColor(10, null)).toBe('#00ff00')
    expect(scoreColor(40, null)).toBe('#00ff00')
  })

  it('never emits a channel outside a byte', () => {
    for (const s of [-5, 0, 1, 4.9, 7.5, 10, 100]) {
      expect(scoreColor(s, null)).toMatch(/^#[0-9a-f]{6}$/)
      expect(scoreColor(s, 2.5)).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})
