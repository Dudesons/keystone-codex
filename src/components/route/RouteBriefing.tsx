// ABOUTME: A route's briefing: one block per pull, in route order, with what the cards say about every mob it holds.
// ABOUTME: Takes the map's place on the route page, and reads the route that is open, so it follows every edit.

import { useEffect, useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { DungeonLookup } from '../../lib/data'
import { quotesDamage } from '../../lib/damage'
import { pullHealth } from '../../lib/health'
import { useI18n } from '../../lib/i18n/context'
import { useKeystone } from '../../lib/keyLevel'
import { routeStats, type Route } from '../../lib/mdt/route'
import { followPull } from '../../lib/pullSelection'
import { routeViewPath } from '../../lib/routeAddress'
import { routeBriefing } from '../../lib/routeBriefing'
import MobTable from '../highlights/MobTable'
import TagFilter from '../highlights/TagFilter'

export default function RouteBriefing({
  slug,
  lookup,
  route,
  current,
}: {
  slug: string
  lookup: DungeonLookup
  route: Route
  /** The current pull's place in the route: the briefing scrolls to its block when it changes. */
  current: number
}) {
  const { t, formatPercent, formatHealth, locale } = useI18n()
  const keystone = useKeystone()
  // Read for the room alone, which the link back to the map keeps.
  const [searchParams] = useSearchParams()
  const pulls = useMemo(() => routeBriefing(route, slug, lookup, locale), [route, slug, lookup, locale])
  const stats = routeStats(route, lookup)
  const hasMobs = pulls.some((pull) => pull.mobs.length > 0)
  const givesDamage = pulls.some((pull) => pull.mobs.some((mob) => quotesDamage(mob.trapHtml)))
  const chips = useMemo(() => pulls.flatMap((pull) => pull.mobs.flatMap((mob) => mob.spells)), [pulls])

  // Which pull is current, and not where it sits: a peer who adds a pull above it moves it down the
  // route without the reader having chosen another, and the page must not jump under their eyes.
  // Pulls that share no id are another route's, which is read from its top, whichever pull is then
  // current: so is a document's route after the stub pull shown before it. Setting the position also
  // stops a smooth scroll begun one render earlier, when the selection changes before the route does.
  const shown = useRef({ current, pulls: route.pulls })
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = shown.current
    shown.current = { current, pulls: route.pulls }
    const sameRoute =
      before.pulls === route.pulls ||
      route.pulls.some(({ id }) => id !== undefined && before.pulls.some((pull) => pull.id === id))
    if (!sameRoute) {
      if (scroller.current) scroller.current.scrollTop = 0
      return
    }
    if (followPull(before.current, before.pulls, route.pulls) === current) return
    scroller.current
      ?.querySelector(`[data-pull-block="${current}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [route.pulls, current])

  return (
    <div ref={scroller} data-testid="route-briefing" className="thin-scroll min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 py-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold text-ink-100">{route.name}</h2>
          <Link
            to={routeViewPath(slug, 'map', searchParams.get('room'))}
            className="text-xs text-ink-400 hover:text-gold-400"
          >
            {t('briefing.toMap')}
          </Link>
        </div>

        {!hasMobs && <p className="text-sm text-ink-400">{t('briefing.noPulls')}</p>}

        {/* With no mob there is no chip to put forward: a pick made elsewhere draws no button here. */}
        {hasMobs && <TagFilter spells={chips} className="mb-3" />}

        {hasMobs && givesDamage && (
          <p className="mb-3 text-[11px] text-ink-400">{t('mob.damageLevel', { n: keystone.level })}</p>
        )}

        {hasMobs &&
          pulls.map((pull) => {
            const { id, clones } = route.pulls[pull.index]
            const forces = stats.cumulative[pull.index] - (pull.index > 0 ? stats.cumulative[pull.index - 1] : 0)
            return (
              <section key={id ?? pull.index} data-pull-block={pull.index} className="mb-6">
                <h3 className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-bold text-ink-950"
                    style={{ background: pull.color }}
                  >
                    {t('mob.pull', { n: pull.index + 1 })}
                  </span>
                  <span data-pull-forces className="text-[11px] text-ink-400 tabular-nums">
                    +{forces} · {formatPercent((stats.cumulative[pull.index] / stats.required) * 100)}
                  </span>
                  {pull.mobs.length > 0 && (
                    <span data-pull-health className="text-[11px] text-ink-500 tabular-nums">
                      {t('common.health', { n: formatHealth(pullHealth(clones, lookup, keystone)) })}
                    </span>
                  )}
                </h3>
                {pull.mobs.length > 0 ? (
                  <MobTable slug={slug} mobs={pull.mobs} trapsOpen />
                ) : (
                  <p className="text-xs text-ink-400">{t('route.emptyPull')}</p>
                )}
              </section>
            )
          })}
      </div>
    </div>
  )
}
