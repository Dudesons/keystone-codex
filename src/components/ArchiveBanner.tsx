// ABOUTME: The strip across an archived dungeon's pages: the season it belonged to, the MDT release it froze at.
// ABOUTME: Renders nothing for a dungeon of the current season.

import { getDungeon } from '../lib/data'
import { useI18n } from '../lib/i18n/context'
import { archivedSeasonOf, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'

/** `seasons` is the real list everywhere but in tests, which archive the current season to see the strip. */
export default function ArchiveBanner({ slug, seasons = seasonList }: { slug: string; seasons?: Season[] }) {
  const { t } = useI18n()
  const season = archivedSeasonOf(slug, seasons)
  const dungeon = getDungeon(slug)
  if (!season || !dungeon) return null

  return (
    <p
      role="note"
      className="shrink-0 border-b border-gold-500/30 bg-gold-500/10 px-4 py-1.5 text-[11px] text-gold-400"
    >
      {t('season.banner', { expansion: season.expansion, n: season.number, version: dungeon.mdtVersion })}
    </p>
  )
}
