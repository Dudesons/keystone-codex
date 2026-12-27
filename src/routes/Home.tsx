// ABOUTME: The home page: one season's dungeons with their codex progress — the current season unless the address picks another.
// ABOUTME: Progress counts what the reader sees, fallback to the base language included.

import { Link, useSearchParams } from 'react-router-dom'
import { seasonFromParam, seasonList, seasonSearch } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import { usePageTitle } from '../lib/usePageTitle'
import DungeonGrid from '../components/DungeonGrid'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SeasonNote from '../components/SeasonNote'
import SeasonPicker from '../components/SeasonPicker'
import SiteFooter from '../components/SiteFooter'
import { useSearch } from '../components/SearchPalette'

/** `seasons` is the real list everywhere but in tests, which give the real season another status to see the picker. */
export default function Home({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const { open: openSearch } = useSearch()
  const [params] = useSearchParams()
  const season = seasonFromParam(params.get('season'), seasons)
  usePageTitle()

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {/* With one season there is nothing to pick: the eyebrow stays the text it always was. */}
          {seasons.length > 1 ? (
            <SeasonPicker seasons={seasons} picked={season} />
          ) : (
            <p className="text-xs font-semibold tracking-[0.2em] text-gold-500">
              {t('home.eyebrow', { expansion: season.expansion.toLocaleUpperCase(locale), n: season.number })}
            </p>
          )}
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('home.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">
            {t('home.intro', { n: season.dungeons.length })}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to={`/tips${seasonSearch(season)}`}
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

      <SeasonNote season={season} />
      <section data-season={season.id}>
        <DungeonGrid slugs={season.dungeons} />
      </section>

      <SiteFooter />
    </div>
  )
}
