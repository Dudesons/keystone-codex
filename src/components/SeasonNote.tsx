// ABOUTME: The line above the home page's grid and the tips page's list when the season shown is not the current one.
// ABOUTME: A preview is not live yet, an archive is over; the current season needs no word.

import { useI18n } from '../lib/i18n/context'
import type { Season } from '../lib/types'

/** No MDT version here: each dungeon carries its own, and its page shows it. */
export default function SeasonNote({ season }: { season: Season }) {
  const { t } = useI18n()
  if (season.status === 'current') return null

  const params = { expansion: season.expansion, n: season.number }
  return (
    <p
      role="note"
      className="mb-6 rounded border border-gold-500/30 bg-gold-500/10 px-3 py-1.5 text-xs text-gold-400"
    >
      {t(season.status === 'preview' ? 'season.previewNote' : 'season.archived', params)}
    </p>
  )
}
