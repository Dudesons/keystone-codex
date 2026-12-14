// ABOUTME: The list an MDT string's routes are picked from before an import: grouped by dungeon, each
// ABOUTME: ticked, with Replace where the reader already has the route, as MDT's own import list.

import { useEffect, useId, useRef, useState } from 'react'
import { dungeonName } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import type { CoveredRoute, IncomingRoute } from '../../lib/mdt/routeBatch'
import type { ImportPick, RouteEntry } from '../../lib/mdt/routeStore'
import DialogFrame from './DialogFrame'

/** A route of the string, and the stored route its `uid` matches, if any. */
export interface ImportRow {
  route: IncomingRoute
  match: RouteEntry | null
}

interface Props {
  rows: ImportRow[]
  /** A batch, even of one route, or a single route: the summary says which. */
  batch: boolean
  onImport: (picks: ImportPick[]) => void
  onCancel: () => void
}

const covered = (route: IncomingRoute): route is CoveredRoute => route.slug !== null

/**
 * MDT's batch import list (`Modules/RouteBatch.lua:247-353`): every route of a dungeon the codex
 * carries ticked, a route of one it does not greyed, and *Replace* unticked on a route whose `uid`
 * matches one the reader has — unticked, the route is imported as a copy. Nothing is written before
 * *Import*.
 */
export default function RouteImportDialog({ rows, batch, onImport, onCancel }: Props) {
  const { t, plural, locale } = useI18n()
  const titleId = useId()
  const importRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [included, setIncluded] = useState(() => rows.map((row) => covered(row.route)))
  const [replacing, setReplacing] = useState(() => rows.map(() => false))

  const picks: ImportPick[] = rows.flatMap((row, i) =>
    included[i] && covered(row.route) ? [{ route: row.route, overwrite: replacing[i] && row.match !== null }] : [],
  )

  // Focus is placed once, when the list opens: on Import when there is anything to import, else on
  // the way out. Ticking afterwards must not move it, so nothing here is a dependency.
  useEffect(() => {
    ;(picks.length ? importRef : cancelRef).current?.focus()
  }, [])

  // Groups in the order their dungeons first appear in the string.
  const groups: { key: string; heading: string; rows: number[] }[] = []
  rows.forEach((row, i) => {
    const key = row.route.slug ?? `mdt:${row.route.mdtIndex}`
    let group = groups.find((g) => g.key === key)
    if (!group) {
      const heading = row.route.slug
        ? dungeonName(row.route.slug, locale)
        : t('routeImport.unknownDungeon', { mdtIndex: row.route.mdtIndex })
      group = { key, heading, rows: [] }
      groups.push(group)
    }
    group.rows.push(i)
  })

  const flip = (set: typeof setIncluded, i: number) => set((values) => values.map((v, j) => (j === i ? !v : v)))
  const only = rows[0]
  const summary = batch
    ? plural('routeImport.summary', rows.length)
    : [
        t('routeImport.single', { dungeon: only.route.slug ? dungeonName(only.route.slug, locale) : '' }),
        only.match ? t('routeImport.singleMatch', { name: only.match.name }) : '',
      ]
        .join(' ')
        .trim()

  return (
    <DialogFrame titleId={titleId} onDismiss={onCancel}>
      <h2 id={titleId} className="text-sm font-semibold text-gold-400">
        {plural('routeImport.title', rows.length)}
      </h2>
      <p className="mt-2 text-xs text-ink-300">{summary}</p>

      <div className="thin-scroll mt-3 max-h-[50vh] space-y-3 overflow-y-auto">
        {groups.map((group) => (
          <section key={group.key}>
            <h3 className="text-[10px] font-bold tracking-widest text-ink-400">{group.heading}</h3>
            {group.rows.some((i) => !covered(rows[i].route)) && (
              <p className="mt-1 text-xs text-ink-500">{t('routeImport.notCovered')}</p>
            )}
            <ul className="mt-1 space-y-1">
              {group.rows.map((i) => {
                const { route, match } = rows[i]
                return (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-200">
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={included[i]}
                        disabled={!covered(route)}
                        onChange={() => flip(setIncluded, i)}
                      />
                      <span className="truncate">
                        {route.name}
                        <span className="text-ink-500"> · {plural('routeImport.pulls', route.pulls)}</span>
                      </span>
                    </label>
                    {match && (
                      <label
                        className="flex items-center gap-2 text-ink-300"
                        title={t('routeImport.replaceTitle', { name: match.name })}
                      >
                        <input
                          type="checkbox"
                          checked={replacing[i]}
                          disabled={!included[i]}
                          onChange={() => flip(setReplacing, i)}
                        />
                        {t('routeImport.replace', { name: match.name })}
                      </label>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          ref={importRef}
          onClick={() => onImport(picks)}
          disabled={picks.length === 0}
          className="flex-1 rounded border border-gold-500/60 bg-gold-500/10 px-2 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20 disabled:opacity-40"
        >
          {t('routeImport.import', { n: picks.length })}
        </button>
        <button
          ref={cancelRef}
          onClick={onCancel}
          className="rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-400 hover:border-ink-600 hover:text-ink-200"
        >
          {t('routeImport.cancel')}
        </button>
      </div>
    </DialogFrame>
  )
}
