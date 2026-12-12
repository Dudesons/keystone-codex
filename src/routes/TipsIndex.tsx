// ABOUTME: The tips index: every written tip, grouped under its dungeon — the current season first, past ones folded.
// ABOUTME: A dungeon's name opens its map; a tip's chip opens the map on the pull it names.

import { Link } from 'react-router-dom'
import { getTipsBySeason, type DungeonTips } from '../lib/tipIndex'
import { seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import ArchivedSeason from '../components/ArchivedSeason'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SiteFooter from '../components/SiteFooter'
import TipList from '../components/highlights/TipList'

/** `seasons` is the real list everywhere but in tests, which archive the current season to see the fold. */
export default function TipsIndex({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const [current, ...archived] = getTipsBySeason(locale, seasons)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <Link to="/" className="text-sm text-ink-400 hover:text-gold-400">
            ←
          </Link>
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('tipsIndex.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">{t('tipsIndex.intro')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LocaleSwitcher />
        </div>
      </header>

      {current.groups.length === 0 && <p className="text-sm text-ink-400">{t('tipsIndex.empty')}</p>}
      <TipGroups groups={current.groups} />

      {archived.map(({ season, groups }) => (
        <ArchivedSeason key={season.id} season={season}>
          <TipGroups groups={groups} />
        </ArchivedSeason>
      ))}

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
