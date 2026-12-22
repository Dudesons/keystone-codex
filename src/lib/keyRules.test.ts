// ABOUTME: Tests which affix is active at a key level and in a week, and what it adds to a mob or a boss.
// ABOUTME: The growth per level is tested through the healths and the damage it gives, in their own tests.

import { describe, expect, it } from 'vitest'
import { keyAt } from '../test/keystone'
import { affixMultiplier, hasWeeklyAffix } from './keyRules'

const MOB = false
const BOSS = true

describe('affixMultiplier', () => {
  it('adds nothing below +7, whatever the week', () => {
    for (const affix of ['fortified', 'tyrannical'] as const) {
      expect(affixMultiplier(keyAt(6, affix), MOB, 'health')).toBe(1)
      expect(affixMultiplier(keyAt(6, affix), BOSS, 'health')).toBe(1)
    }
  })

  it.each([7, 8, 9])('strengthens mobs alone at +%i in a Fortified week', (level) => {
    expect(affixMultiplier(keyAt(level, 'fortified'), MOB, 'health')).toBe(1.2)
    expect(affixMultiplier(keyAt(level, 'fortified'), MOB, 'damage')).toBe(1.2)
    expect(affixMultiplier(keyAt(level, 'fortified'), BOSS, 'health')).toBe(1)
    expect(affixMultiplier(keyAt(level, 'fortified'), BOSS, 'damage')).toBe(1)
  })

  it.each([7, 8, 9])('strengthens bosses alone at +%i in a Tyrannical week', (level) => {
    expect(affixMultiplier(keyAt(level, 'tyrannical'), MOB, 'health')).toBe(1)
    expect(affixMultiplier(keyAt(level, 'tyrannical'), MOB, 'damage')).toBe(1)
    expect(affixMultiplier(keyAt(level, 'tyrannical'), BOSS, 'health')).toBe(1.25)
    expect(affixMultiplier(keyAt(level, 'tyrannical'), BOSS, 'damage')).toBe(1.15)
  })

  it('strengthens both from +10, whatever the week', () => {
    for (const affix of ['fortified', 'tyrannical'] as const) {
      for (const level of [10, 12, 35]) {
        expect(affixMultiplier(keyAt(level, affix), MOB, 'health')).toBe(1.2)
        expect(affixMultiplier(keyAt(level, affix), MOB, 'damage')).toBe(1.2)
        expect(affixMultiplier(keyAt(level, affix), BOSS, 'health')).toBe(1.25)
        expect(affixMultiplier(keyAt(level, affix), BOSS, 'damage')).toBe(1.15)
      }
    }
  })
})

describe('hasWeeklyAffix', () => {
  it('is true from +7 to +9, where the week decides which affix is active', () => {
    const levels = Array.from({ length: 35 }, (_, i) => i + 1)
    expect(levels.filter(hasWeeklyAffix)).toEqual([7, 8, 9])
  })
})
