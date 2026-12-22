// ABOUTME: The damage figures of a text, Wowhead's or ours, rewritten for a key level.
// ABOUTME: Pure. A text gives a Mythic 0's damage, before armour and defensives; absorbs are left as they are.

import { getSpell } from './data'
import { formatDamage } from './i18n/format'
import type { Locale } from './i18n/locales'
import { affixMultiplier, keyScaling, type Keystone } from './keyRules'
import type { Enemy } from './types'

/**
 * What a Mythic 0's damage is multiplied by in a key: the curve MDT gives health, with the game's own
 * Fortified and Tyrannical. MDT shows no damage, so there is no number of its to match, nor any
 * rounding. Checked against combat logs from +19 to +21: see
 * docs/plans/2026-12-16-damage-by-key-level-design.md.
 */
export const damageMultiplier = (key: Keystone, boss: boolean): number =>
  keyScaling(key.level, affixMultiplier(key, boss, 'damage'))

/** The two ways Wowhead's English words an absorb: "absorbs the next 250045", "the next 142526 healing". */
const ABSORB = /absorb(?:s|ing)?(?: up to)?(?: the next)? (\d{4,})|next (\d{4,}) healing/gi

/**
 * What the mob's spells absorb. Read in English whatever the language on screen: a figure is the same in both,
 * and one pattern then finds it in the translation and in our own text.
 */
const absorbs = (enemy: Enemy): number[] =>
  enemy.spells.flatMap(({ id }) =>
    [...(getSpell(id, 'en')?.description ?? '').matchAll(ABSORB)].map((m) => Number(m[1] ?? m[2])),
  )

/** A figure of ours, `387k`, `9,7k` or `2.7M`; or a tag, matched so that nothing is looked for inside it. */
const WRITTEN = /<[^>]*>|(?<![\d.,])(\d+(?:[.,](\d+))?)[\s\u00a0\u202f]?([kM])(?![\p{L}\d])/gu

/**
 * Our own text in a key: a trap, a note or the prose, already rendered to HTML.
 *
 * There, `k` and `M` mean damage; health is written in words. A figure that rounds one of the mob's absorbs is
 * that absorb.
 */
export function writtenAtLevel(html: string, enemy: Enemy, key: Keystone, locale: Locale): string {
  const held = absorbs(enemy)
  const multiplier = damageMultiplier(key, enemy.isBoss === true)
  return html.replace(WRITTEN, (match, digits?: string, decimals = '', suffix?: string) => {
    if (!digits) return match
    const unit = suffix === 'M' ? 1e6 : 1e3
    const value = Number(digits.replace(',', '.')) * unit
    const step = unit / 10 ** decimals.length
    if (held.some((absorb) => Math.abs(absorb - value) < step)) return match
    return formatDamage(locale, value * multiplier)
  })
}

/** A figure of Wowhead's: bare digits, from a thousand up. */
const SCALED = /(?<![\d.,])\d{4,}(?!\d)/g
/**
 * Damage under a thousand is no damage: the tooltip was never given the spell's scaling. Each language words it
 * its own way, and a description not yet translated is in English, so both are looked for in either.
 */
const UNSCALED =
  /(?<![\d.,])\d{1,3}(?=\s+(?:\p{Lu}\p{L}*\s+(?:and\s+\p{Lu}\p{L}*\s+)?)?damage\b|\s+points?\s+de\s+dégâts)/gu

/** A reference to another spell that Wowhead did not resolve, `$13313221` or `$Spelldesc1226031`: its digits are an id. */
const UNRESOLVED = /\$(?:spelldesc)?\d+/gi

/** Wowhead's description in a key, in plain text. A figure it does not really have reads `?`. */
export function tooltipAtLevel(text: string, enemy: Enemy, key: Keystone, locale: Locale): string {
  const held = absorbs(enemy)
  const multiplier = damageMultiplier(key, enemy.isBoss === true)
  return text
    .replace(UNRESOLVED, '?')
    .replace(UNSCALED, '?')
    .replace(SCALED, (digits) => {
      const value = Number(digits)
      return formatDamage(locale, held.includes(value) ? value : value * multiplier)
    })
}

/** Whether a text, ours or Wowhead's, holds a figure the functions above rewrite. */
export const quotesDamage = (text?: string): boolean => /\d[kM](?![\p{L}\d])|\d{4}/u.test((text ?? '').replace(UNRESOLVED, ''))
