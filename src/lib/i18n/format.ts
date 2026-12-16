// ABOUTME: Turns a dictionary entry into a string: interpolation, plurals, numbers, percentages.
// ABOUTME: Takes its dictionary and locale as arguments, so the rules are testable on their own.

/**
 * Turning a dictionary entry into a string: interpolation, plural selection, numbers.
 *
 * Everything here takes its dictionary and locale as arguments rather than reading a
 * context, so the rules are testable on their own. `context.tsx` binds them.
 */

import type { Dictionary, PluralKey, TranslationKey } from './en'
import type { Locale } from './locales'

export type Params = Record<string, string | number>

const PLACEHOLDER = /\{(\w+)\}/g

/** `{n}` is replaced by `params.n`. An unknown placeholder is left alone rather than blanked. */
export function interpolate(template: string, params?: Params): string {
  if (!params) return template
  return template.replace(PLACEHOLDER, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

export function translate(dict: Dictionary, key: TranslationKey, params?: Params): string {
  const template = (dict as Record<string, string | undefined>)[key]
  // Unreachable through the typed API; the key itself is the most useful thing to show.
  if (template === undefined) return key
  return interpolate(template, params)
}

/**
 * Picks between `<key>.one` and `<key>.other` through `Intl.PluralRules`.
 *
 * Not over-engineering for two languages: English and French disagree at zero — "0 units"
 * against « 0 unité » — and `Intl` already knows that. `n` is available as a placeholder
 * without being passed explicitly.
 */
export function pluralize(
  dict: Dictionary,
  locale: Locale,
  key: PluralKey,
  n: number,
  params?: Params,
): string {
  const entries = dict as Record<string, string | undefined>
  const category = new Intl.PluralRules(locale).select(n)
  // Locales with `few`/`many` fall back to `other`, which is the only form we always write.
  const template = entries[`${key}.${category}`] ?? entries[`${key}.other`]
  if (template === undefined) return `${key}.other`
  return interpolate(template, { n, ...params })
}

export const formatNumber = (locale: Locale, value: number): string =>
  new Intl.NumberFormat(locale).format(value)

/** `value` is a percentage, 0–100, the way the route stats compute it. */
export const formatPercent = (locale: Locale, value: number, digits = 0): string =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value / 100)

/**
 * A health, with MDT's digits (`FormatEnemyHealth`, `MythicDungeonTools.lua:172-183`): none
 * below a thousand, one decimal in thousands, two in millions, three from a billion. The
 * separator and the suffix are the reader's language's: `17.20M`, `17,20 M`.
 *
 * MDT rounds the binary double of `amount / 1e6` through `string.format("%.2fm", …)`, where
 * `Intl` rounds the exact decimal value half up: 17,205,000 would read `17.21M` here against
 * MDT's `17.20m`. The value is rounded the way MDT does before `Intl` sees it, through the same
 * division and `toFixed`. Two things still differ:
 * - an exact binary tie, such as 1,125,000: C's `printf` rounds it to even (`1.12m`), `toFixed`
 *   rounds it up (`1.13`);
 * - the tier boundaries: 999,950 to 999,999 read `1.0M` here where MDT writes `1000.0k`, and
 *   999,995,000 to 999,999,999 read `1.00B` where MDT writes `1000.00m`.
 */
export const formatHealth = (locale: Locale, value: number): string => {
  const [scale, digits] = value >= 1e9 ? [1e9, 3] : value >= 1e6 ? [1e6, 2] : value >= 1e3 ? [1e3, 1] : [1, 0]
  const rounded = Number((value / scale).toFixed(digits)) * scale
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(rounded)
}

/**
 * An ability's damage, from a thousand up: three significant digits, as many as the estimate is worth, and the
 * suffix our cards are written with, `820k` and `1.28M`, in either language.
 */
export const formatDamage = (locale: Locale, value: number): string => {
  const rounded = Number(value.toPrecision(3))
  return rounded >= 1e6 ? `${formatNumber(locale, rounded / 1e6)}M` : `${formatNumber(locale, rounded / 1e3)}k`
}
