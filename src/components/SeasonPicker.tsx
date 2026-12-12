// ABOUTME: The season menu on the home page and /tips: one option per season, grouped by expansion.
// ABOUTME: Picking writes ?season=<id> into the address, and clears it for the current season.

import { useSearchParams } from 'react-router-dom'
import { useI18n } from '../lib/i18n/context'
import type { TranslationKey } from '../lib/i18n/en'
import { seasonSearch } from '../lib/seasons'
import type { Season, SeasonStatus } from '../lib/types'

/** How an option names its season. Closed, the menu reads like the eyebrow it replaces. */
const OPTION: Record<SeasonStatus, TranslationKey> = {
  current: 'season.option',
  preview: 'season.preview',
  archived: 'season.archived',
}

export default function SeasonPicker({ seasons, picked }: { seasons: Season[]; picked: Season }) {
  const { t } = useI18n()
  const [, setSearchParams] = useSearchParams()
  // In the order seasons.json gives: an expansion's group opens where its first season sits.
  const expansions = [...new Set(seasons.map((s) => s.expansion))]

  return (
    <select
      aria-label={t('season.picker')}
      value={picked.id}
      onChange={(event) => {
        const next = seasons.find((s) => s.id === event.target.value)
        // The address is the pick, so a shared link says which season it shows.
        if (next) setSearchParams(seasonSearch(next))
      }}
      className="-ml-1 cursor-pointer rounded bg-transparent px-1 text-xs font-semibold uppercase tracking-[0.2em] text-gold-500 transition hover:text-gold-400"
    >
      {expansions.map((expansion) => (
        <optgroup key={expansion} label={expansion} className="bg-ink-900 normal-case tracking-normal text-ink-300">
          {seasons
            .filter((s) => s.expansion === expansion)
            .map((s) => (
              <option key={s.id} value={s.id} className="bg-ink-900 text-ink-100">
                {t(OPTION[s.status], { expansion: s.expansion, n: s.number })}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  )
}
