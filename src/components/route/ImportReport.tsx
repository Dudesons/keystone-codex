// ABOUTME: What an import through the list did, route by route and dungeon by dungeon, with a link to
// ABOUTME: each other dungeon that received a route, and what stayed out.

import { dungeonName } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import type { ImportOutcome } from '../../lib/mdt/routeStore'

interface Props {
  /** The page's dungeon: its routes need no link, the page has opened one. */
  slug: string
  outcomes: ImportOutcome[]
  /** Routes of covered dungeons the reader left unticked. */
  unticked: number
  /** Routes of dungeons the codex does not cover. */
  uncovered: number
}

export default function ImportReport({ slug, outcomes, unticked, uncovered }: Props) {
  const { t, plural, locale } = useI18n()
  const slugs = [...new Set(outcomes.map((o) => o.slug))]
  const line = (o: ImportOutcome) =>
    o.replaced !== undefined
      ? t('routeImport.replaced', { name: o.name, old: o.replaced })
      : o.copyOf !== undefined
        ? t('routeImport.copy', { name: o.name, match: o.copyOf })
        : t('routeImport.added', { name: o.name })
  const leftOut = [
    unticked > 0 ? plural('routeImport.unticked', unticked) : null,
    uncovered > 0 ? plural('routeImport.uncovered', uncovered) : null,
  ].filter((part): part is string => part !== null)

  return (
    <div
      data-testid="import-report"
      role="status"
      className="space-y-2 rounded border border-threat-low/40 bg-threat-low/10 px-3 py-2 text-xs text-threat-low"
    >
      {slugs.map((s) => (
        <div key={s}>
          <p className="font-semibold">{dungeonName(s, locale)}</p>
          <ul>
            {outcomes
              .filter((o) => o.slug === s)
              .map((o) => (
                <li key={o.id}>{line(o)}</li>
              ))}
          </ul>
          {/* A plain hash link: the app routes on the hash, and the page remounts on another dungeon. */}
          {s !== slug && (
            <a href={`#/d/${s}/route`} className="underline hover:text-ink-100">
              {t('routeImport.open', { dungeon: dungeonName(s, locale) })}
            </a>
          )}
        </div>
      ))}
      {leftOut.length > 0 && <p>{t('routeImport.leftOut', { parts: leftOut.join(', ') })}</p>}
    </div>
  )
}
