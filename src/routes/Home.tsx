// ABOUTME: The home page: the current season's dungeons with their codex progress, past seasons folded below.
// ABOUTME: Progress counts what the reader sees, fallback to the base language included.

import { Link } from 'react-router-dom'
import { archivedSeasons, currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import ArchivedSeason from '../components/ArchivedSeason'
import DungeonGrid from '../components/DungeonGrid'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SiteFooter from '../components/SiteFooter'
import { useSearch } from '../components/SearchPalette'

/** `seasons` is the real list everywhere but in tests, which archive the current season to see the fold. */
export default function Home({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const { open: openSearch } = useSearch()
  const season = currentSeason(seasons)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-[0.2em] text-gold-500">
            {t('home.eyebrow', { expansion: season.expansion.toLocaleUpperCase(locale), n: season.number })}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('home.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">
            {t('home.intro', { n: season.dungeons.length })}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/tips"
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('nav.tips')}
          </Link>
          <button
            onClick={openSearch}
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('search.open')}
          </button>
          <LocaleSwitcher />
        </div>
      </header>

      <section data-season={season.id}>
        <DungeonGrid slugs={season.dungeons} />
      </section>

      {archivedSeasons(seasons).map((archived) => (
        <ArchivedSeason key={archived.id} season={archived}>
          <DungeonGrid slugs={archived.dungeons} />
        </ArchivedSeason>
      ))}

      <SiteFooter />
    </div>
  )
}
