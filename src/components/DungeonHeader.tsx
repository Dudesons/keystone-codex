// ABOUTME: The bar every dungeon page wears: name, forces, packs, timer, and the fixed tab menu
// ABOUTME: (Overview, Codex, Route). Page-specific controls come in as children.

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { dungeonName, type DungeonLookup } from '../lib/data'
import { getDungeonContent } from '../lib/content'
import { useI18n } from '../lib/i18n/context'
import { DEFAULT_LOCALE } from '../lib/i18n/locales'
import { seasonOf, seasonSearch } from '../lib/seasons'
import type { Season } from '../lib/types'
import LocaleSwitcher from './LocaleSwitcher'
import { useSearch } from './SearchPalette'
import SeasonBanner from './SeasonBanner'

/** Which of the three fixed tabs is current. */
export type DungeonTab = 'overview' | 'codex' | 'route'

export default function DungeonHeader({
  slug,
  lookup,
  view,
  note,
  seasons,
  children,
}: {
  slug: string
  lookup: DungeonLookup
  view: DungeonTab
  note?: string
  /** Only tests pass it, to give the real season another status; the banner and the way back read the real list otherwise. */
  seasons?: Season[]
  children?: ReactNode
}) {
  const { t, plural, locale } = useI18n()
  const { open: openSearch } = useSearch()
  const content = getDungeonContent(slug, locale)
  // The way back leads to the dungeon's own season: a bare "/" shows the current one.
  const season = seasonOf(slug, seasons)
  const name = dungeonName(slug, locale)
  // Guides and groups name dungeons in English, so a reader in another language keeps that name in sight.
  const english = dungeonName(slug, DEFAULT_LOCALE)

  // Reused by every tab: the active one carries the gold treatment, the rest stay dim until
  // hovered. Real links, not buttons — a tab is an address, so it has to be one.
  const tab = (value: DungeonTab, to: string, label: string) => (
    <Link
      to={to}
      className={`rounded px-3 py-1 text-xs font-semibold transition ${
        view === value ? 'bg-gold-500/15 text-gold-400' : 'text-ink-400 hover:text-ink-100'
      }`}
    >
      {label}
    </Link>
  )

  return (
    <>
      <SeasonBanner slug={slug} version={lookup.dungeon.mdtVersion} seasons={seasons} />
      {/* Wraps rather than crushing the title: on a narrow screen the controls drop under the
          dungeon's name, and wrap among themselves when a session badge joins them. */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink-800 px-4 py-2.5">
        <Link to={`/${season ? seasonSearch(season) : ''}`} className="text-sm text-ink-400 hover:text-gold-400">
          ←
        </Link>
        <div className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate font-semibold text-ink-100">{name}</h1>
            {english !== name && (
              <span lang="en" className="truncate text-xs text-ink-400">
                {english}
              </span>
            )}
          </div>
          <p className="text-[11px] text-ink-400">
            {plural('common.forces', lookup.dungeon.totalCount)} ·{' '}
            {plural('common.packs', lookup.packs.size)}
            {content?.timer ? ` · ${t('common.minutes', { n: content.timer })}` : ''}
            {note ? ` · ${note}` : ''}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {children}
          <button
            onClick={openSearch}
            className="rounded border border-ink-800 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('search.open')}
          </button>
          <div className="flex items-center gap-1 rounded-lg border border-ink-800 bg-ink-900 p-0.5">
            {tab('overview', `/d/${slug}`, t('tab.overview'))}
            {tab('codex', `/d/${slug}/codex`, t('tab.codex'))}
            {tab('route', `/d/${slug}/route`, t('tab.route'))}
          </div>
          <LocaleSwitcher />
        </div>
      </header>
    </>
  )
}
