// ABOUTME: Tests a mob's health at a key level against values worked out by hand from MDT's function.
// ABOUTME: Covers Fortified and Tyrannical, both roundings, a pull's total and a route's level.

import { describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup } from './data'
import { keyAt } from '../test/keystone'
import { getIndicators } from './indicators'
import { DEFAULT_KEY_LEVEL, enemyHealth, healthMultiplier, keyLevel, pullHealth } from './health'
import type { Enemy } from './types'

// Awaited here rather than in a beforeAll: the lookups below are read while the file is collected.
await Promise.all([loadDungeon('murder-row', 'en'), loadDungeon('ruby-life-pools', 'en')])

const murderRow = getLookup('murder-row')!
const byName = (name: string, slug = 'murder-row'): Enemy => {
  const enemy = getLookup(slug)!.dungeon.enemies.find((e) => e.name === name)
  if (!enemy) throw new Error(`no mob named ${name} in ${slug}`)
  return enemy
}

/** 7,783,812 base health, no `isBoss`. */
const captain = byName('Bribed Captain')
/** 23,648,734 base health, `isBoss`. */
const xathuux = byName('Xathuux the Annihilator')

/*
 * Every hand-worked value below starts from one of these base healths. They are the current
 * season's, and an MDT update can change them; this test fails first, and says why.
 */
describe('the base healths the hand-worked values start from', () => {
  it('MDT changed a base health: re-derive the hand-worked values by hand', () => {
    expect(captain.health).toBe(7_783_812)
    expect(xathuux.health).toBe(23_648_734)
    expect(byName('Keen Taskmaster').health).toBe(3_243_255)
    expect(byName('Row Hooligan').health).toBe(1_945_953)
    expect(byName('Thunderhead', 'ruby-life-pools').health).toBe(8_432_463)
  })
})

/*
 * MDT:CalculateEnemyHealth (MythicDungeonTools.lua:113-145):
 *   multiplier = round2(affix × 1.07^min(level − 1, 9) × 1.1^max(0, level − 10))
 *   health     = round0(multiplier × base)
 * with affix = 1.2 for a non-boss and 1.25 for a boss from +10, 1 below. The site adds the one of the
 * week from +7 to +9, which MDT leaves out.
 *
 *   1.07^1 = 1.07                       1.07^9 = 1.838459…     1.1^10 = 2.593742…
 *   1.07^6 = 1.500730                   1.07^8 = 1.718186
 *   +7:   1.2 × 1.500730 = 1.800876 → 1.80       1.25 × 1.500730 = 1.875913 → 1.88
 *   +9:   1.2 × 1.718186 = 2.061823 → 2.06       1.25 × 1.718186 = 2.147733 → 2.15
 *   +10:  1.2 × 1.838459 = 2.206151 → 2.21       1.25 × 1.838459 = 2.298074 → 2.30
 *   +11:  2.206151 × 1.1 = 2.426766 → 2.43       2.298074 × 1.1 = 2.527881 → 2.53
 *   +20:  2.206151 × 2.593742 = 5.722188 → 5.72  2.298074 × 2.593742 = 5.960612 → 5.96
 */
describe('enemyHealth — against values worked out from MDT’s function', () => {
  it('scales a non-boss ×1.07 at +2', () => {
    // 7,783,812 × 1.07 = 8,328,678.84
    expect(enemyHealth(captain, keyAt(2))).toBe(8_328_679)
  })

  it('scales a boss ×1.07 at +2, with no affix yet', () => {
    // 23,648,734 × 1.07 = 25,304,145.38
    expect(enemyHealth(xathuux, keyAt(2))).toBe(25_304_145)
  })

  it('adds Fortified to a non-boss at +10', () => {
    // 7,783,812 × 2.21 = 17,202,224.52
    expect(enemyHealth(captain, keyAt(10))).toBe(17_202_225)
  })

  it('adds Tyrannical to a boss at +10', () => {
    // 23,648,734 × 2.30 = 54,392,088.2
    expect(enemyHealth(xathuux, keyAt(10))).toBe(54_392_088)
  })

  it('switches to ×1.1 per level from +11, for a non-boss', () => {
    // 7,783,812 × 2.43 = 18,914,663.16
    expect(enemyHealth(captain, keyAt(11))).toBe(18_914_663)
  })

  it('switches to ×1.1 per level from +11, for a boss', () => {
    // 23,648,734 × 2.53 = 59,831,297.02
    expect(enemyHealth(xathuux, keyAt(11))).toBe(59_831_297)
  })

  it('reaches +20, for a non-boss', () => {
    // 7,783,812 × 5.72 = 44,523,404.64
    expect(enemyHealth(captain, keyAt(20))).toBe(44_523_405)
  })

  it('reaches +20, for a boss', () => {
    // 23,648,734 × 5.96 = 140,946,454.64
    expect(enemyHealth(xathuux, keyAt(20))).toBe(140_946_455)
  })

  it('leaves the base health untouched at +1', () => {
    expect(enemyHealth(captain, keyAt(1))).toBe(captain.health)
    expect(enemyHealth(xathuux, keyAt(1))).toBe(xathuux.health)
  })

  it('treats a boss and a non-boss alike until +7', () => {
    // 1.07^5 = 1.402552 → 1.40, no affix below +7.
    expect(healthMultiplier(keyAt(6), false)).toBe(1.4)
    expect(healthMultiplier(keyAt(6), true)).toBe(1.4)
    expect(healthMultiplier(keyAt(10), false)).toBe(2.21)
    expect(healthMultiplier(keyAt(10), true)).toBe(2.3)
  })
})

describe('enemyHealth — the week’s affix, from +7 to +9', () => {
  it('adds Fortified to a non-boss alone in a Fortified week', () => {
    // 7,783,812 × 1.80 = 14,010,861.6
    expect(enemyHealth(captain, keyAt(7, 'fortified'))).toBe(14_010_862)
    // 23,648,734 × 1.50
    expect(enemyHealth(xathuux, keyAt(7, 'fortified'))).toBe(35_473_101)
  })

  it('adds Tyrannical to a boss alone in a Tyrannical week', () => {
    // 7,783,812 × 1.50
    expect(enemyHealth(captain, keyAt(7, 'tyrannical'))).toBe(11_675_718)
    // 23,648,734 × 1.88 = 44,459,619.92
    expect(enemyHealth(xathuux, keyAt(7, 'tyrannical'))).toBe(44_459_620)
  })

  it('reaches +9, the last level the week decides', () => {
    expect(healthMultiplier(keyAt(9, 'fortified'), false)).toBe(2.06)
    expect(healthMultiplier(keyAt(9, 'fortified'), true)).toBe(1.72)
    expect(healthMultiplier(keyAt(9, 'tyrannical'), false)).toBe(1.72)
    expect(healthMultiplier(keyAt(9, 'tyrannical'), true)).toBe(2.15)
  })

  it('makes no difference at +10, where both are active', () => {
    expect(enemyHealth(captain, keyAt(10, 'tyrannical'))).toBe(17_202_225)
    expect(enemyHealth(xathuux, keyAt(10, 'tyrannical'))).toBe(54_392_088)
  })

  it('drops Fortified for an enemy that sets ignoreFortified', () => {
    expect(enemyHealth({ ...captain, ignoreFortified: true }, keyAt(7, 'fortified'))).toBe(11_675_718)
  })
})

describe('enemyHealth — the rounding to an integer', () => {
  /*
   * At +7 a non-boss's multiplier is exactly 1.5 in a Tyrannical week (1.07^6 = 1.500730 → 1.50),
   * so an odd base health lands on an exact half. MDT rounds with ("%.0f"):format(x), and the game client's runtime rounds a
   * tie to even: `/run print(("%.0f"):format(4.5), ("%.0f"):format(7.5), ("%.0f"):format(2.5))`
   * prints `4 8 2` (measured 2026-12-14). Math.round would round both of these up.
   */
  it('rounds an exact half down when the lower neighbour is even', () => {
    // Keen Taskmaster: 3,243,255 × 1.5 = 4,864,882.5
    expect(enemyHealth(byName('Keen Taskmaster'), keyAt(7, 'tyrannical'))).toBe(4_864_882)
  })

  it('rounds an exact half up when the upper neighbour is even', () => {
    // Row Hooligan: 1,945,953 × 1.5 = 2,918,929.5
    expect(enemyHealth(byName('Row Hooligan'), keyAt(7, 'tyrannical'))).toBe(2_918_930)
  })
})

describe('enemyHealth — the flags MDT reads', () => {
  it('drops Fortified for an enemy that sets ignoreFortified', () => {
    // 1.07^9 = 1.838459 → 1.84; 7,783,812 × 1.84 = 14,322,214.08
    expect(enemyHealth({ ...captain, ignoreFortified: true }, keyAt(10))).toBe(14_322_214)
  })

  it('leaves a boss’s Tyrannical alone under ignoreFortified', () => {
    expect(enemyHealth({ ...xathuux, ignoreFortified: true }, keyAt(10))).toBe(54_392_088)
  })

  it('takes Tyrannical from MDT’s isBoss even where the card ranks the mob a miniboss', () => {
    // Thunderhead: MDT flags it isBoss, its card says `rank: miniboss`. AGENTS.md records why
    // health follows MDT here: the number is MDT's. 8,432,463 × 2.30 = 19,394,664.9
    const thunderhead = byName('Thunderhead', 'ruby-life-pools')
    expect(thunderhead.isBoss).toBe(true)
    expect(getIndicators('ruby-life-pools', thunderhead).rank).toBe('miniboss')
    expect(enemyHealth(thunderhead, keyAt(10))).toBe(19_394_665)
  })
})

describe('healthMultiplier — levels where the multiplier is exact in binary', () => {
  it('is exactly 1.5 at +7 without the week’s affix, and 19.75 for a non-boss at +33', () => {
    expect(healthMultiplier(keyAt(7, 'tyrannical'), false)).toBe(1.5)
    expect(healthMultiplier(keyAt(33), false)).toBe(19.75)
  })

  it('reaches 24.9 for a boss at +35', () => {
    expect(healthMultiplier(keyAt(35), true)).toBe(24.9)
  })
})

describe('pullHealth', () => {
  const ref = (enemy: Enemy) => ({ enemyIdx: enemy.mdtIdx, cloneIdx: enemy.clones[0].mdtIdx })

  it('sums each unit’s rounded health, as MDT’s pull total does', () => {
    // 17,202,225 + 54,392,088
    expect(pullHealth([ref(captain), ref(xathuux)], murderRow, keyAt(10))).toBe(71_594_313)
  })

  it('rounds each unit before summing, to even on a tie', () => {
    // Two Keen Taskmasters at +7 in a Tyrannical week: each is 3,243,255 × 1.5 = 4,864,882.5, which rounds to
    // 4,864,882. Summing first and rounding after would give 9,729,765, and Math.round per
    // unit 9,729,766.
    const taskmaster = byName('Keen Taskmaster')
    const clones = taskmaster.clones.map((clone) => ({ enemyIdx: taskmaster.mdtIdx, cloneIdx: clone.mdtIdx }))
    expect(clones).toHaveLength(2)
    expect(pullHealth(clones, murderRow, keyAt(7, 'tyrannical'))).toBe(9_729_764)
  })

  it('counts a clone the dungeon does not hold for nothing', () => {
    expect(pullHealth([ref(captain), { enemyIdx: 999, cloneIdx: 1 }], murderRow, keyAt(10))).toBe(17_202_225)
  })

  it('is zero for an empty pull', () => {
    expect(pullHealth([], murderRow, keyAt(10))).toBe(0)
  })
})

describe('keyLevel', () => {
  it('takes a route’s difficulty from +1 to +35 as it is', () => {
    expect(keyLevel(1)).toBe(1)
    expect(keyLevel(15)).toBe(15)
    expect(keyLevel(35)).toBe(35)
  })

  it('falls back to +10 for a route that names no level, or one MDT would not offer', () => {
    expect(DEFAULT_KEY_LEVEL).toBe(10)
    expect(keyLevel(undefined)).toBe(DEFAULT_KEY_LEVEL)
    expect(keyLevel(0)).toBe(DEFAULT_KEY_LEVEL)
    expect(keyLevel(36)).toBe(DEFAULT_KEY_LEVEL)
    expect(keyLevel(12.5)).toBe(DEFAULT_KEY_LEVEL)
  })
})
