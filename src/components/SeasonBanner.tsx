// ABOUTME: The strip across a dungeon's pages when its season is not the current one.
// ABOUTME: A preview names MDT's development data, an archive the release it froze at; a current dungeon wears none.

import { useI18n } from '../lib/i18n/context'
import { seasonList, seasonOf } from '../lib/seasons'
import type { Season } from '../lib/types'

/**
 * `version` is the MDT release the dungeon itself was extracted from, which the caller reads from
 * the dungeon: it is not the release currently installed. `seasons` is the real list everywhere
 * but in tests, which give the real season another status to see the strip.
 */
export default function SeasonBanner({
  slug,
  version,
  seasons = seasonList,
}: {
  slug: string
  version: string
  seasons?: Season[]
}) {
  const { t } = useI18n()
  const season = seasonOf(slug, seasons)
  if (!season || season.status === 'current') return null

  const params = { expansion: season.expansion, n: season.number, version }
  return (
    <p
      role="note"
      className="shrink-0 border-b border-gold-500/30 bg-gold-500/10 px-4 py-1.5 text-[11px] text-gold-400"
    >
      {t(season.status === 'preview' ? 'season.bannerPreview' : 'season.banner', params)}
    </p>
  )
}
