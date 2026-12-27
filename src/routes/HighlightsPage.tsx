// ABOUTME: A dungeon's briefing page: the shared header, the dungeon's written summary if it has one,
// ABOUTME: the reader's pick of spell tags, its mobs table, its trap list, and its boss cards.

import { use } from 'react'
import { useParams } from 'react-router-dom'
import DungeonHeader from '../components/DungeonHeader'
import UnknownDungeon from '../components/UnknownDungeon'
import NoMobsYet from '../components/NoMobsYet'
import MobTable from '../components/highlights/MobTable'
import TrapList from '../components/highlights/TrapList'
import TipList from '../components/highlights/TipList'
import BossStrip from '../components/highlights/BossStrip'
import TagFilter from '../components/highlights/TagFilter'
import SiteFooter from '../components/SiteFooter'
import { loadDungeon } from '../lib/codex'
import { dungeonName, getLookup, isDungeon } from '../lib/data'
import { getDungeonContent } from '../lib/content'
import { quotesDamage } from '../lib/damage'
import { getHighlights } from '../lib/highlights'
import { useI18n } from '../lib/i18n/context'
import { useKeystone } from '../lib/keyLevel'
import { usePageTitle } from '../lib/usePageTitle'

export default function HighlightsPage() {
  const { slug = '' } = useParams()
  const { t, locale } = useI18n()
  const { level } = useKeystone()
  // Before the early return: a hook runs on every render. An unknown dungeon has the site's name alone.
  usePageTitle(isDungeon(slug) ? { page: [dungeonName(slug, locale), t('tab.overview')] } : undefined)
  if (!isDungeon(slug)) return <UnknownDungeon />
  use(loadDungeon(slug, locale))
  const lookup = getLookup(slug)!

  const content = getDungeonContent(slug, locale)
  const highlights = getHighlights(slug, locale)
  const givesDamage =
    [...highlights.mobs, ...highlights.bosses].some((mob) => quotesDamage(mob.trapHtml)) ||
    highlights.traps.some((trap) => quotesDamage(trap.html))
  // One pick governs the mob table and the boss cards, so the row offers the tags of both.
  const chips = [...highlights.mobs, ...highlights.bosses].flatMap((mob) => mob.spells)

  return (
    <div className="flex h-full flex-col">
      <DungeonHeader slug={slug} lookup={lookup} view="overview" />

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-6 py-8">
          {content?.summary && (
            <p className="mb-8 max-w-3xl text-sm leading-relaxed text-ink-300">
              {content.summary}
            </p>
          )}
          <NoMobsYet dungeon={lookup.dungeon} />
          <TagFilter spells={chips} className="mb-4" />
          {givesDamage && (
            <p className="mb-3 text-[11px] text-ink-400">{t('mob.damageLevel', { n: level })}</p>
          )}
          {highlights.mobs.length > 0 && (
            <section className="mb-10">
              <h2 className="mb-2 text-xs font-semibold tracking-[0.2em] text-gold-500">
                {t('highlights.mobs')}
              </h2>
              <MobTable slug={slug} mobs={highlights.mobs} />
            </section>
          )}
          {highlights.traps.length > 0 && (
            <section className="mb-10">
              <h2 className="mb-3 text-xs font-semibold tracking-[0.2em] text-gold-500">
                {t('highlights.traps')}
              </h2>
              <TrapList slug={slug} traps={highlights.traps} />
            </section>
          )}
          {highlights.tips.length > 0 && (
            <section className="mb-10">
              <h2 className="mb-3 text-xs font-semibold tracking-[0.2em] text-gold-500">
                {t('highlights.tips')}
              </h2>
              <TipList slug={slug} tips={highlights.tips} />
            </section>
          )}
          {highlights.bosses.length > 0 && (
            <section className="mb-10">
              <h2 className="mb-3 text-xs font-semibold tracking-[0.2em] text-gold-500">
                {t('highlights.bosses')}
              </h2>
              <BossStrip slug={slug} bosses={highlights.bosses} />
            </section>
          )}
          <SiteFooter />
        </div>
      </div>
    </div>
  )
}
