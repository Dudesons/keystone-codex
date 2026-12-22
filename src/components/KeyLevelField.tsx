// ABOUTME: The key a route is read at: a select of MDT's levels, +1 to +35, and the week's affix where it counts.
// ABOUTME: Controlled — it shows the level and the affix it is given, and reports the ones picked.

import { MAX_KEY_LEVEL, MIN_KEY_LEVEL } from '../lib/health'
import { useI18n } from '../lib/i18n/context'
import { hasWeeklyAffix, type WeeklyAffix } from '../lib/keyRules'

const LEVELS = Array.from({ length: MAX_KEY_LEVEL - MIN_KEY_LEVEL + 1 }, (_, i) => MIN_KEY_LEVEL + i)
const AFFIXES: WeeklyAffix[] = ['fortified', 'tyrannical']

const SELECT =
  'rounded border border-ink-700 bg-ink-900 px-1.5 py-1 text-xs text-ink-100 tabular-nums focus:border-gold-500 focus:outline-none'

/**
 * A select rather than a typed number. A level typed digit by digit passes through every
 * intermediate value, 1 on the way to 12, and in a session each one would reach every
 * participant. A select commits one level per choice, and offers no level MDT does not.
 *
 * The affix is asked for only at the levels where the week decides which one is active: nothing the
 * site reads names the week's, and at any other level the answer would change nothing.
 */
export default function KeyLevelField({
  level,
  onLevel,
  affix,
  onAffix,
}: {
  level: number
  onLevel: (level: number) => void
  affix: WeeklyAffix
  onAffix: (affix: WeeklyAffix) => void
}) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-1.5">
      <label className="flex items-center gap-1.5 text-[11px] text-ink-400">
        {t('dungeon.keyLevel')}
        <select value={level} onChange={(e) => onLevel(Number(e.target.value))} className={SELECT}>
          {LEVELS.map((n) => (
            <option key={n} value={n}>
              +{n}
            </option>
          ))}
        </select>
      </label>
      {hasWeeklyAffix(level) && (
        <select
          aria-label={t('dungeon.weeklyAffix')}
          title={t('dungeon.weeklyAffix')}
          value={affix}
          onChange={(e) => onAffix(e.target.value as WeeklyAffix)}
          className={SELECT}
        >
          {AFFIXES.map((name) => (
            <option key={name} value={name}>
              {t(`affix.${name}`)}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
