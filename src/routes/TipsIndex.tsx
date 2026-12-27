// ABOUTME: The tips index: one season's written tips, grouped under their dungeon — the current season unless the address picks another.
// ABOUTME: A dungeon's name opens its map; a tip's chip opens the map on the pull it names.

import { use } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { loadDungeons } from '../lib/codex'
import { getSeasonTips, type DungeonTips } from '../lib/tipIndex'
import { seasonFromParam, seasonList, seasonSearch } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import { usePageTitle } from '../lib/usePageTitle'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SeasonNote from '../components/SeasonNote'
import SeasonPicker from '../components/SeasonPicker'
import SiteFooter from '../components/SiteFooter'
import TipList from '../components/highlights/TipList'

/** `seasons` is the real list everywhere but in tests, which give the real season another status to see the picker. */
export default function TipsIndex({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const [params] = useSearchParams()
  const season = seasonFromParam(params.get('season'), seasons)
  usePageTitle({ page: [t('tipsIndex.title')] })
  use(loadDungeons(season.dungeons, locale))
  const groups = getSeasonTips(locale, season)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {/* Back to the home page on the same season. */}
          <Link to={`/${seasonSearch(season)}`} className="text-sm text-ink-400 hover:text-gold-400">
            ←
          </Link>
          {/* With one season there is nothing to pick, and the page stays as it always was. */}
          {seasons.length > 1 && (
            <div className="mt-2">
              <SeasonPicker seasons={seasons} picked={season} />
            </div>
          )}
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('tipsIndex.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">{t('tipsIndex.intro')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LocaleSwitcher />
        </div>
      </header>

      <SeasonNote season={season} />
      {groups.length === 0 && <p className="text-sm text-ink-400">{t('tipsIndex.empty')}</p>}
      <TipGroups groups={groups} />

      <SiteFooter />
    </div>
  )
}

function TipGroups({ groups }: { groups: DungeonTips[] }) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.slug} className="mb-10">
          <h2 className="mb-3">
            <Link
              to={`/d/${group.slug}/codex`}
              className="text-xs font-semibold tracking-[0.2em] text-gold-500 hover:text-gold-400"
            >
              {group.name}
            </Link>
          </h2>
          <TipList slug={group.slug} tips={group.tips} />
        </section>
      ))}
    </>
  )
}
