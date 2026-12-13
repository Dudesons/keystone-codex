// ABOUTME: What a dungeon's card on the home page shows, computed from the dungeon's data and cards.
// ABOUTME: The codexData plugin runs it at build time, so the home page reads a few numbers instead of every dungeon.

import { contentProgress, getDungeonContent } from './content'
import { dungeonList, getDungeon } from './data'
import { getHighlights } from './highlights'
import { LOCALES, type Locale } from './i18n/locales'

export interface HomeCard {
  /** Cards a reader of this language sees written, fallback included, out of the dungeon's mobs. */
  written: number
  total: number
  timer?: string
  summary?: string
  /**
   * Not `DungeonSummary.bosses`: that is written by the extraction out of MDT's `isBoss`, which
   * flags every unit appearing in an encounter and cannot see a card demoting one. This is the
   * same list the briefing shows, so the two pages cannot drift apart.
   */
  bossCount: number
  /** Zero bosses, zero packs and zero forces would read as data: a dungeon with no mob has none yet. */
  hasMobs: boolean
}

export type HomeCardTable = Record<string, Partial<Record<Locale, HomeCard>>>

export function homeCard(slug: string, locale: Locale): HomeCard {
  const summary = dungeonList.find((d) => d.slug === slug)
  const dungeon = getDungeon(slug)
  const content = getDungeonContent(slug, locale)
  const progress = dungeon
    ? contentProgress(slug, [...new Set(dungeon.enemies.map((e) => e.id))], locale)
    : { written: 0, total: 0 }
  return {
    ...progress,
    timer: content?.timer,
    summary: content?.summary,
    bossCount: getHighlights(slug, locale).bosses.length,
    hasMobs: (dungeon?.enemies.length ?? summary?.mobCount ?? 0) > 0,
  }
}

/** Every dungeon's card, in every language: what the plugin writes into `virtual:codex/home-cards`. */
export function homeCards(): HomeCardTable {
  return Object.fromEntries(
    dungeonList.map(({ slug }) => [slug, Object.fromEntries(LOCALES.map((locale) => [locale, homeCard(slug, locale)]))]),
  )
}
