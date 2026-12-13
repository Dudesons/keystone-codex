// ABOUTME: A grid of dungeon cards — map, counts, timer, summary and codex progress — one per slug given.
// ABOUTME: The home page draws the season it shows with it, one card per dungeon that season lists.

import { Link } from 'react-router-dom'
import { dungeonList, getDungeon } from '../lib/data'
import { contentProgress, getDungeonContent } from '../lib/content'
import { getHighlights } from '../lib/highlights'
import { useI18n } from '../lib/i18n/context'
import type { Dungeon, DungeonSummary } from '../lib/types'
import MapImage from './MapImage'

export default function DungeonGrid({ slugs }: { slugs: string[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {slugs.map((slug) => {
        const summary = dungeonList.find((d) => d.slug === slug)
        if (!summary) return null
        return <DungeonCard key={summary.slug} summary={summary} dungeon={getDungeon(summary.slug)} />
      })}
    </div>
  )
}

/**
 * One dungeon's card. The dungeon is handed in rather than looked up here so that a test can give
 * it a real dungeon with its enemies emptied — what MDT's development branch carries for a dungeon
 * it lists before populating it.
 */
export function DungeonCard({ summary, dungeon }: { summary: DungeonSummary; dungeon: Dungeon | undefined }) {
  const { t, plural, locale } = useI18n()
  const content = getDungeonContent(summary.slug, locale)
  const progress = dungeon
    ? contentProgress(summary.slug, [...new Set(dungeon.enemies.map((e) => e.id))], locale)
    : { written: 0, total: 0 }
  // Not `summary.bosses`: that is written by the extraction out of MDT's `isBoss`, which
  // flags every unit appearing in an encounter and cannot see a card demoting one. This
  // is the same list the briefing shows, so the two pages cannot drift apart.
  const bosses = getHighlights(summary.slug, locale).bosses.length
  // Zero bosses, zero packs and zero forces would read as data: a dungeon with no mob has none yet.
  const hasMobs = (dungeon?.enemies.length ?? summary.mobCount) > 0

  return (
    <Link
      to={`/d/${summary.slug}`}
      className="group overflow-hidden rounded-lg border border-ink-700 bg-ink-900 transition hover:border-gold-500"
    >
      <div className="relative h-32 overflow-hidden bg-ink-950">
        <MapImage
          slug={summary.slug}
          loading="lazy"
          className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80"
          comingClassName="flex h-full w-full items-center justify-center text-xs font-semibold tracking-[0.2em] text-ink-600"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/40 to-transparent" />
      </div>

      <div className="p-3">
        <h2 className="font-semibold text-ink-100 group-hover:text-gold-400">
          {summary.englishName}
        </h2>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-400">
          {hasMobs ? (
            <>
              <span>{plural('home.bosses', bosses)}</span>
              <span>{plural('common.packs', summary.packCount)}</span>
              <span>{plural('common.forces', summary.totalCount)}</span>
            </>
          ) : (
            <span>{t('home.dataComing')}</span>
          )}
          {content?.timer && (
            <span className="text-gold-500">{t('common.minutes', { n: content.timer })}</span>
          )}
        </div>
        {content?.summary && <p className="mt-2 text-xs text-ink-400">{content.summary}</p>}

        <div className="mt-3 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-gold-500"
              style={{ width: `${progress.total ? (progress.written / progress.total) * 100 : 0}%` }}
            />
          </div>
          <span className="text-[10px] text-ink-600 tabular-nums">
            {t('home.cards', { written: progress.written, total: progress.total })}
          </span>
        </div>
      </div>
    </Link>
  )
}
