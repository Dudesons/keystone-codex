// ABOUTME: A mob's forces, its share of the dungeon's requirement, its health and MDT's efficiency score.
// ABOUTME: Mounted both in the map tooltip and in the route's mob panel, so they cannot diverge.

import { contribution, scoreColor, typicalScore } from '../../lib/contribution'
import { enemyHealth } from '../../lib/health'
import { useI18n } from '../../lib/i18n/context'
import { useKeystone } from '../../lib/keyLevel'
import type { Dungeon, Enemy } from '../../lib/types'

export default function MobStats({
  enemy,
  dungeon,
  cardBelow = false,
}: {
  enemy: Enemy
  dungeon: Dungeon
  /**
   * True where `MobCard` is mounted right below, as in the route's mob panel: its header already
   * gives the forces count and one unit's health, so this block keeps the share and the score
   * alone. False in the map tooltip, the default, where there is no `MobCard` beneath and the
   * forces count is the primary number.
   */
  cardBelow?: boolean
}) {
  const { t, plural, formatPercent, formatHealth } = useI18n()
  const keystone = useKeystone()
  const { count, share, score } = contribution(enemy, dungeon)

  // `MobCard`'s header says `common.noForce` and the health whenever it is mounted right below:
  // printing either again here would be the duplication `cardBelow` exists to avoid. A forceless
  // mob has no share and no score either, so nothing is left to show.
  if (cardBelow && count === 0) return null

  return (
    <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
      {!cardBelow &&
        (count > 0 ? (
          <span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums">{plural('common.forces', count)}</span>
        ) : (
          <span className="whitespace-nowrap text-ink-400">{t('common.noForce')}</span>
        ))}
      {count > 0 && (
        <span data-testid="mob-share" className="whitespace-nowrap text-ink-400 tabular-nums">
          {formatPercent(share, 2)} {t('map.share')}
        </span>
      )}
      {!cardBelow && (
        <span data-testid="mob-health" className="whitespace-nowrap text-ink-400 tabular-nums">
          {t('common.health', { n: formatHealth(enemyHealth(enemy, keystone)) })}
        </span>
      )}
      {score != null && (
        <span className="ml-auto whitespace-nowrap text-ink-400">
          {t('map.score')}{' '}
          <span
            data-testid="mob-score"
            className="font-semibold tabular-nums"
            style={{ color: scoreColor(score, typicalScore(dungeon)) }}
          >
            {score.toFixed(1)}
          </span>
        </span>
      )}
    </div>
  )
}
