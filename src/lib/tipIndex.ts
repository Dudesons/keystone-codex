// ABOUTME: The tips written for a season, grouped by dungeon — what the /tips page lists for the season it shows.
// ABOUTME: Pure derivation over getHighlights: a card written tomorrow raises the page for free.

/**
 * Every tip in a season, dungeon by dungeon.
 *
 * Nothing is authored for this view. `getHighlights` already collects the mobs carrying tips and
 * sorts them most-dangerous-first, so the index inherits that order rather than choosing a second
 * one that could disagree with the briefing's.
 *
 * A season's dungeons come from `seasons.json`, which is also what keeps `content/__fixtures__/`
 * out: a fixture belongs to no season.
 */

import { dungeonList } from './data'
import { getHighlights, type HighlightTip } from './highlights'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import { currentSeason } from './seasons'
import type { Season } from './types'

export interface DungeonTips {
  slug: string
  /** English, as every other view names a dungeon — MDT has no other. */
  name: string
  tips: HighlightTip[]
}

/**
 * A dungeon nobody has written a tip for is left out rather than shown empty: a column of empty
 * headings reads as a broken page, not an honest one.
 */
export function getSeasonTips(
  locale: Locale = DEFAULT_LOCALE,
  season: Season = currentSeason(),
): DungeonTips[] {
  return season.dungeons
    .map((slug) => ({
      slug,
      name: dungeonList.find((d) => d.slug === slug)?.englishName ?? slug,
      tips: getHighlights(slug, locale).tips,
    }))
    .filter((group) => group.tips.length > 0)
}
