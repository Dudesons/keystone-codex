// ABOUTME: A past season, folded away under its name; the home page and the tips index both use it.
// ABOUTME: Closed by default, so a page stays about the season players are running.

import type { ReactNode } from 'react'
import { useI18n } from '../lib/i18n/context'
import type { Season } from '../lib/types'

export default function ArchivedSeason({ season, children }: { season: Season; children: ReactNode }) {
  const { t } = useI18n()

  return (
    <details data-season={season.id} className="mt-10">
      <summary className="cursor-pointer text-xs font-semibold tracking-[0.2em] text-ink-400 hover:text-gold-400">
        {t('season.archived', { expansion: season.expansion, n: season.number })}
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  )
}
