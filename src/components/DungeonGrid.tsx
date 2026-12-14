// ABOUTME: A grid of dungeon cards — map, counts, timer, summary and codex progress — one per slug given.
// ABOUTME: The home page draws the season it shows with it, one card per dungeon that season lists.

import { Link } from 'react-router-dom'
import { getHomeCard, loadDungeon } from '../lib/codex'
import { dungeonList, dungeonName } from '../lib/data'
import type { HomeCard } from '../lib/homeCards'
import { useI18n } from '../lib/i18n/context'
import type { DungeonSummary } from '../lib/types'
import MapImage from './MapImage'

export default function DungeonGrid({ slugs }: { slugs: string[] }) {
  const { locale } = useI18n()
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {slugs.map((slug) => {
        const summary = dungeonList.find((d) => d.slug === slug)
        const card = getHomeCard(slug, locale)
        if (!summary || !card) return null
        return <DungeonCard key={summary.slug} summary={summary} card={card} />
      })}
    </div>
  )
}

/**
 * One dungeon's card. Its figures are handed in rather than looked up here so that a test can give
 * it a dungeon MDT has not populated yet.
 */
export function DungeonCard({ summary, card }: { summary: DungeonSummary; card: HomeCard }) {
  const { t, plural, locale } = useI18n()

  // Starts the dungeon on the way as soon as the reader points at it. A failure is not reported
  // here: the load keeps it, and the page the click leads to shows it with its reload button.
  const prefetch = () => {
    loadDungeon(summary.slug, locale).catch(() => {})
  }

  return (
    <Link
      to={`/d/${summary.slug}`}
      onPointerEnter={prefetch}
      onFocus={prefetch}
      className="group overflow-hidden rounded-lg border border-ink-700 bg-ink-900 transition hover:border-gold-500"
    >
      <div className="relative h-32 overflow-hidden bg-ink-950">
        <MapImage
          slug={summary.slug}
          size="card"
          loading="lazy"
          className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80"
          comingClassName="flex h-full w-full items-center justify-center text-xs font-semibold tracking-[0.2em] text-ink-600"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/40 to-transparent" />
      </div>

      <div className="p-3">
        <h2 className="font-semibold text-ink-100 group-hover:text-gold-400">
          {dungeonName(summary.slug, locale)}
        </h2>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-400">
          {card.hasMobs ? (
            <>
              <span>{plural('home.bosses', card.bossCount)}</span>
              <span>{plural('common.packs', summary.packCount)}</span>
              <span>{plural('common.forces', summary.totalCount)}</span>
            </>
          ) : (
            <span>{t('home.dataComing')}</span>
          )}
          {card.timer && <span className="text-gold-500">{t('common.minutes', { n: card.timer })}</span>}
        </div>
        {card.summary && <p className="mt-2 text-xs text-ink-400">{card.summary}</p>}

        <div className="mt-3 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-gold-500"
              style={{ width: `${card.total ? (card.written / card.total) * 100 : 0}%` }}
            />
          </div>
          <span className="text-[10px] text-ink-600 tabular-nums">
            {t('home.cards', { written: card.written, total: card.total })}
          </span>
        </div>
      </div>
    </Link>
  )
}
