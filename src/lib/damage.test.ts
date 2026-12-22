// ABOUTME: Tests the damage figures of a text at a key level, against values worked out by hand.
// ABOUTME: Sweeps the real descriptions and cards too: what they word as an absorb must not be scaled.

import { describe, expect, it } from 'vitest'
import { keyAt } from '../test/keystone'
import { loadEverything } from '../test/load'
import { getDungeonContent, getMobContent, inlineMarkdown } from './content'
import { damageMultiplier, quotesDamage, tooltipAtLevel, writtenAtLevel } from './damage'
import { dungeonList, getDungeon, getLookup, getSpell } from './data'
import { LOCALES } from './i18n/locales'
import type { Enemy } from './types'

// Awaited here rather than in a beforeAll: the pool below is read while the file is collected.
await loadEverything()

const pool = dungeonList.flatMap(({ slug }) => getDungeon(slug)!.enemies.map((enemy) => ({ slug, enemy })))

const inFangs = (id: number): Enemy => getLookup('altar-of-fangs')!.enemyById.get(id)!
/** Not a boss. Its Blood Sacrifice absorbs the next 142526 healing. */
const chieftain = inFangs(270_306)
const boss: Enemy = { ...chieftain, isBoss: true }

/*
 * multiplier = affix × 1.07^min(level − 1, 9) × 1.1^max(0, level − 10)
 * with affix = 1.2 for a non-boss and 1.15 for a boss from +10, for one of them from +7 to +9
 * depending on the week, and 1 below.
 *
 *   1.07^5 = 1.402552    1.07^8 = 1.718186    1.07^9 = 1.838459    1.1^10 = 2.593742
 *   +9:   1.718186 × 1.2 = 2.061823           1.718186 × 1.15 = 1.975914
 *   +10:  1.838459 × 1.2 = 2.206151           1.838459 × 1.15 = 2.114228
 *   +11:  2.206151 × 1.1 = 2.426766           2.114228 × 1.1 = 2.325651
 *   +20:  2.206151 × 2.593742 = 5.722187      2.114228 × 2.593742 = 5.483763
 */
describe('damageMultiplier', () => {
  it('leaves a Mythic 0’s damage as it is at +1', () => {
    expect(damageMultiplier(keyAt(1), false)).toBe(1)
    expect(damageMultiplier(keyAt(1), true)).toBe(1)
  })

  it('makes no difference between a boss and a mob below +7', () => {
    expect(damageMultiplier(keyAt(6), false)).toBeCloseTo(1.402552, 5)
    expect(damageMultiplier(keyAt(6), true)).toBeCloseTo(1.402552, 5)
  })

  it('adds the week’s affix alone from +7 to +9', () => {
    expect(damageMultiplier(keyAt(9, 'fortified'), false)).toBeCloseTo(2.061823, 5)
    expect(damageMultiplier(keyAt(9, 'fortified'), true)).toBeCloseTo(1.718186, 5)
    expect(damageMultiplier(keyAt(9, 'tyrannical'), false)).toBeCloseTo(1.718186, 5)
    expect(damageMultiplier(keyAt(9, 'tyrannical'), true)).toBeCloseTo(1.975914, 5)
  })

  it('adds both affixes from +10', () => {
    expect(damageMultiplier(keyAt(10), false)).toBeCloseTo(2.206151, 5)
    expect(damageMultiplier(keyAt(10), true)).toBeCloseTo(2.114228, 5)
  })

  it('climbs by a tenth a level past +10', () => {
    expect(damageMultiplier(keyAt(11), false)).toBeCloseTo(2.426766, 5)
    expect(damageMultiplier(keyAt(11), true)).toBeCloseTo(2.325651, 5)
    expect(damageMultiplier(keyAt(20), false)).toBeCloseTo(5.722187, 5)
    expect(damageMultiplier(keyAt(20), true)).toBeCloseTo(5.483763, 5)
  })
})

describe('writtenAtLevel — our own text', () => {
  it('scales a figure in thousands, for a mob and for a boss', () => {
    // 387,000 × 2.206151 = 853,780; × 2.114228 = 818,206
    expect(writtenAtLevel('Frontal cone, 387k.', chieftain, keyAt(10), 'en')).toBe('Frontal cone, 854k.')
    expect(writtenAtLevel('Frontal cone, 387k.', boss, keyAt(10), 'en')).toBe('Frontal cone, 818k.')
  })

  it('turns thousands into millions where they get there, with the reader’s decimal mark', () => {
    // 581,000 × 2.206151 = 1,281,774
    expect(writtenAtLevel('hits for 581k', chieftain, keyAt(10), 'en')).toBe('hits for 1.28M')
    expect(writtenAtLevel('frappe pour 581k', chieftain, keyAt(10), 'fr')).toBe('frappe pour 1,28M')
  })

  it('scales a figure in millions', () => {
    // 2,700,000 × 2.206151 = 5,956,608
    expect(writtenAtLevel('around 2.7M on one target', chieftain, keyAt(10), 'en')).toBe('around 5.96M on one target')
  })

  it('reads either decimal mark', () => {
    // 9,700 × 2.206151 = 21,399.7
    expect(writtenAtLevel('9.7k per second', chieftain, keyAt(10), 'en')).toBe('21.4k per second')
    expect(writtenAtLevel('9,7k par seconde', chieftain, keyAt(10), 'fr')).toBe('21,4k par seconde')
  })

  it('scales every figure of a sentence, and nothing else in it', () => {
    // 58,000 × 2.206151 = 127,957; 24,000 × 2.206151 = 52,948
    expect(
      writtenAtLevel('58k Nature on impact, then 24k every second for 8 sec, within 5 yards, -30% speed', chieftain, keyAt(10), 'en'),
    ).toBe('128k Nature on impact, then 52.9k every second for 8 sec, within 5 yards, -30% speed')
  })

  it('leaves an absorb as the mob’s own spell gives it', () => {
    // 87,000 × 2.206151 = 191,935. The 143k is the 142526 of Blood Sacrifice.
    expect(writtenAtLevel('87k physical and absorbs the next 143k of healing', chieftain, keyAt(10), 'en')).toBe(
      '192k physical and absorbs the next 143k of healing',
    )
  })

  it('leaves the tags of the rendered text alone', () => {
    const html = inlineMarkdown('**387k** from [the boss](https://example.com/387k)')
    expect(writtenAtLevel(html, boss, keyAt(10), 'en')).toBe(
      '<strong>818k</strong> from <a href="https://example.com/387k">the boss</a>',
    )
  })

  it('leaves health in words, and a letter that only begins a word', () => {
    const text = '0.6 million health, 12 kicks, 30 Minions'
    expect(writtenAtLevel(text, chieftain, keyAt(10), 'en')).toBe(text)
    // A hyphen is no letter: 387,000 × 2.206151 = 853,780
    expect(writtenAtLevel('a 387k-a-hit frontal', chieftain, keyAt(10), 'en')).toBe('a 854k-a-hit frontal')
  })

  it('follows the week’s affix from +7 to +9', () => {
    // 387,000 × 2.061823 = 797,925 in a Fortified week; × 1.718186 = 664,938 in a Tyrannical one
    expect(writtenAtLevel('Frontal cone, 387k.', chieftain, keyAt(9, 'fortified'), 'en')).toBe('Frontal cone, 798k.')
    expect(writtenAtLevel('Frontal cone, 387k.', chieftain, keyAt(9, 'tyrannical'), 'en')).toBe('Frontal cone, 665k.')
  })

  it('is the text as written at +1', () => {
    expect(writtenAtLevel('581k, then 9.7k a second', chieftain, keyAt(1), 'en')).toBe('581k, then 9.7k a second')
  })
})

describe('tooltipAtLevel — Wowhead’s descriptions', () => {
  it('scales the bare figures, in both languages', () => {
    // 387,930 × 2.114228 = 820,172
    expect(tooltipAtLevel('inflicting 387930 Physical damage to players.', boss, keyAt(10), 'en')).toBe(
      'inflicting 820k Physical damage to players.',
    )
    expect(tooltipAtLevel('infligeant 387930 points de dégâts physiques.', boss, keyAt(10), 'fr')).toBe(
      'infligeant 820k points de dégâts physiques.',
    )
    // 387,930 × 2.114228 × 1.21 = 992,409
    expect(tooltipAtLevel('inflicting 387930 Physical damage to players.', boss, keyAt(12), 'en')).toBe(
      'inflicting 992k Physical damage to players.',
    )
  })

  it('follows the week’s affix from +7 to +9', () => {
    // 387,930 × 1.975914 = 766,516 in a Tyrannical week; × 1.718186 = 666,536 in a Fortified one
    const text = 'inflicting 387930 Physical damage to players.'
    expect(tooltipAtLevel(text, boss, keyAt(9, 'tyrannical'), 'en')).toBe('inflicting 767k Physical damage to players.')
    expect(tooltipAtLevel(text, boss, keyAt(9, 'fortified'), 'en')).toBe('inflicting 667k Physical damage to players.')
  })

  it('writes an absorb in the same style, at its own value', () => {
    // 87,284 × 2.206151 = 192,562
    expect(
      tooltipAtLevel('inflicting 87284 Physical damage and causing the next 142526 healing to be absorbed.', chieftain, keyAt(10), 'en'),
    ).toBe('inflicting 193k Physical damage and causing the next 143k healing to be absorbed.')
  })

  it('puts a question mark where Wowhead holds no real figure', () => {
    expect(tooltipAtLevel('inflicting 5  Nature damage every 1 sec within 10 yards.', chieftain, keyAt(10), 'en')).toBe(
      'inflicting ?  Nature damage every 1 sec within 10 yards.',
    )
    expect(tooltipAtLevel('inflige 0 points de dégâts d’ombre à moins de 50 m.', chieftain, keyAt(10), 'fr')).toBe(
      'inflige ? points de dégâts d’ombre à moins de 50 m.',
    )
    expect(tooltipAtLevel('Inflicts 12 damage, reduced by 15%.', chieftain, keyAt(10), 'en')).toBe('Inflicts ? damage, reduced by 15%.')
  })

  it('puts one too where Wowhead left a reference to another spell, whose digits are no damage', () => {
    expect(tooltipAtLevel('to enemies within $13313221 yards every 1 sec.', chieftain, keyAt(10), 'en')).toBe(
      'to enemies within ? yards every 1 sec.',
    )
    expect(tooltipAtLevel('$Spelldesc1226031', chieftain, keyAt(10), 'en')).toBe('?')
  })

  it('leaves durations, radii and percentages alone', () => {
    const text = 'Increases damage done by 20% for 1.5 sec, within 60 yards, up to 12 times.'
    expect(tooltipAtLevel(text, chieftain, keyAt(20), 'en')).toBe(text)
  })
})

describe('quotesDamage', () => {
  it('tells a text with a figure from one without', () => {
    expect(quotesDamage('Frontal cone, 387k.')).toBe(true)
    expect(quotesDamage('inflicting 387930 Physical damage')).toBe(true)
    expect(quotesDamage('Stuns for 2 sec within 10 yards. 0.6 million health.')).toBe(false)
    expect(quotesDamage('within $13313221 yards')).toBe(false)
    expect(quotesDamage('$Spelldesc1226031')).toBe(false)
    expect(quotesDamage(undefined)).toBe(false)
  })
})

/*
 * The rules above are patterns, and the next `npm run data` or the next card may word something
 * they were not written for. These read every real text and fail on it.
 */
describe('the real descriptions and cards', () => {
  it('scales no figure a description words as an absorb', () => {
    const scaled = pool.flatMap(({ slug, enemy }) =>
      enemy.spells.flatMap(({ id }) => {
        const text = getSpell(id, 'en')?.description ?? ''
        // Looser than the module's own pattern on purpose: any figure a few words from either one.
        const worded = [...text.matchAll(/absorb[^.,\d]{0,40}?(\d{4,})|(\d{4,})(?=[^.,\d]{0,15}\bhealing\b)/gi)]
        return worded
          .map((m) => Number(m[1] ?? m[2]))
          .filter((n) => tooltipAtLevel(String(n), enemy, keyAt(10), 'en') !== tooltipAtLevel(String(n), enemy, keyAt(1), 'en'))
          .map((n) => `${slug} ${enemy.name} ${id}: ${n}`)
      }),
    )
    expect(scaled).toEqual([])
  })

  it('scales no figure a card words as an absorb or a shield', () => {
    const worded = /absorb\w*[^.,\d]{0,25}?(\d+k)|(\d+k)[^.,\d]{0,12}(?:absorb|shield)|bouclier[^.,\d]{0,20}(\d+k)/gi
    const scaled = pool.flatMap(({ slug, enemy }) =>
      LOCALES.flatMap((locale) => {
        const card = getMobContent(slug, enemy.id, locale)
        return [card?.trap, card?.html, ...(card?.spells ?? []).map((s) => s.note)].flatMap((text) =>
          [...(text ?? '').replace(/<[^>]*>/g, '').matchAll(worded)]
            .map((m) => m[1] ?? m[2] ?? m[3])
            .filter((figure) => writtenAtLevel(figure, enemy, keyAt(10), locale) !== figure)
            .map((figure) => `${slug} ${enemy.name} (${locale}): ${figure}`),
        )
      }),
    )
    expect(scaled).toEqual([])
  })

  it('finds no figure in a dungeon’s own words, which no mob’s level scales', () => {
    const quoting = dungeonList.flatMap(({ slug }) =>
      LOCALES.filter((locale) => {
        const plan = getDungeonContent(slug, locale)
        return quotesDamage(plan?.summary) || quotesDamage(plan?.html)
      }).map((locale) => `${slug} (${locale})`),
    )
    expect(quoting).toEqual([])
  })

  it('finds health written in words on every card, since `M` means damage', () => {
    const written = pool.flatMap(({ slug, enemy }) =>
      LOCALES.flatMap((locale) => {
        const card = getMobContent(slug, enemy.id, locale)
        return [card?.trap, card?.html, ...(card?.spells ?? []).map((s) => s.note)].flatMap((text) =>
          [...(text ?? '').matchAll(/\d[kM]\s(?:health|HP\b|(?:de\s)?(?:points de vie|PV\b))|\d\sM\s(?:de\s)?(?:points de vie|PV\b)/g)].map(
            (m) => `${slug} ${enemy.name} (${locale}): ${m[0]}`,
          ),
        )
      }),
    )
    expect(written).toEqual([])
  })
})
