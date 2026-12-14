// ABOUTME: The key level a route is read at: a select of MDT's levels, +1 to +35.
// ABOUTME: Controlled — it shows the level it is given and reports the one picked.

import { MAX_KEY_LEVEL, MIN_KEY_LEVEL } from '../lib/health'
import { useI18n } from '../lib/i18n/context'

const LEVELS = Array.from({ length: MAX_KEY_LEVEL - MIN_KEY_LEVEL + 1 }, (_, i) => MIN_KEY_LEVEL + i)

/**
 * A select rather than a typed number. A level typed digit by digit passes through every
 * intermediate value, 1 on the way to 12, and in a session each one would reach every
 * participant. A select commits one level per choice, and offers no level MDT does not.
 */
export default function KeyLevelField({
  level,
  onChange,
}: {
  level: number
  onChange: (level: number) => void
}) {
  const { t } = useI18n()
  return (
    <label className="flex items-center gap-1.5 text-[11px] text-ink-400">
      {t('dungeon.keyLevel')}
      <select
        value={level}
        onChange={(e) => onChange(Number(e.target.value))}
        className="rounded border border-ink-700 bg-ink-900 px-1.5 py-1 text-xs text-ink-100 tabular-nums focus:border-gold-500 focus:outline-none"
      >
        {LEVELS.map((n) => (
          <option key={n} value={n}>
            +{n}
          </option>
        ))}
      </select>
    </label>
  )
}
