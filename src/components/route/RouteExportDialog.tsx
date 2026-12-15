// ABOUTME: The list a reader picks their routes from, to copy them as one MDT string: grouped by dungeon,
// ABOUTME: a checkbox for each route and one for each dungeon, as MDT's Multiple Routes export.

import { useEffect, useId, useRef, useState } from 'react'
import { dungeonName } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import type { ShareableRoute } from '../../lib/mdt/routeStore'
import DialogFrame from './DialogFrame'

/** A dungeon's routes worth sharing, as the list shows them. */
export interface ExportGroup {
  slug: string
  routes: ShareableRoute[]
}

/** A route ticked in the list, with the dungeon it is stored under. */
export type PickedRoute = ShareableRoute & { slug: string }

interface Props {
  /** The season's dungeons holding a route worth sharing, in the season's order. */
  groups: ExportGroup[]
  /** The route to start ticked, the reader's own open route; null for none. */
  startTicked: { slug: string; id: string } | null
  /** The ticked routes, in the list's order. */
  onCopy: (routes: PickedRoute[]) => void
  onCancel: () => void
}

const keyOf = (slug: string, id: string) => `${slug}:${id}`

/**
 * MDT's *Multiple Routes* export (`Modules/RouteBatch.lua:449-513`), without its search box: a checkbox
 * for each route, with its pull count, and one for each dungeon, which ticks or clears all its routes
 * and says how many are ticked (`RouteBatch.lua:384-397`, `421-431`). The open route starts ticked
 * (`RouteBatch.lua:459-467`). Nothing is copied before *Copy*.
 */
export default function RouteExportDialog({ groups, startTicked, onCopy, onCancel }: Props) {
  const { t, plural, locale } = useI18n()
  const titleId = useId()
  const copyRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [ticked, setTicked] = useState<Set<string>>(() => {
    if (!startTicked) return new Set()
    const start = keyOf(startTicked.slug, startTicked.id)
    const listed = groups.some((g) => g.routes.some((r) => keyOf(g.slug, r.id) === start))
    return new Set(listed ? [start] : [])
  })

  const picked = groups.flatMap((g) =>
    g.routes.filter((r) => ticked.has(keyOf(g.slug, r.id))).map((r) => ({ ...r, slug: g.slug })),
  )

  // Focus is placed once, when the list opens, as the import list places it: on Copy when a route
  // starts ticked, else on the way out. Ticking afterwards must not move it.
  useEffect(() => {
    ;(picked.length ? copyRef : cancelRef).current?.focus()
  }, [])

  const setAll = (keys: string[], on: boolean) =>
    setTicked((current) => {
      const next = new Set(current)
      for (const key of keys) {
        if (on) next.add(key)
        else next.delete(key)
      }
      return next
    })

  return (
    <DialogFrame titleId={titleId} onDismiss={onCancel}>
      <h2 id={titleId} className="text-sm font-semibold text-gold-400">
        {t('routeExport.title')}
      </h2>
      <p className="mt-2 text-xs text-ink-300">
        {groups.length ? t('routeExport.summary') : t('routeExport.none')}
      </p>

      {groups.length > 0 && (
        <div className="thin-scroll mt-3 max-h-[50vh] space-y-3 overflow-y-auto">
          {groups.map((group) => {
            const keys = group.routes.map((r) => keyOf(group.slug, r.id))
            const count = keys.filter((key) => ticked.has(key)).length
            const all = count === keys.length
            return (
              <section key={group.slug}>
                <label className="flex items-center gap-2 text-[10px] font-bold tracking-widest text-ink-400">
                  <input type="checkbox" checked={all} onChange={() => setAll(keys, !all)} />
                  {t('routeExport.group', { dungeon: dungeonName(group.slug, locale), n: count, total: keys.length })}
                </label>
                <ul className="mt-1 space-y-1 pl-5">
                  {group.routes.map((route, i) => (
                    <li key={route.id} className="text-xs text-ink-200">
                      <label className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ticked.has(keys[i])}
                          onChange={() => setAll([keys[i]], !ticked.has(keys[i]))}
                        />
                        <span className="truncate">
                          {route.name}{' '}
                          <span className="text-ink-500">· {plural('routeImport.pulls', route.pulls)}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        {groups.length > 0 && (
          <button
            ref={copyRef}
            onClick={() => onCopy(picked)}
            disabled={picked.length === 0}
            className="flex-1 rounded border border-gold-500/60 bg-gold-500/10 px-2 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20 disabled:opacity-40"
          >
            {t('routeExport.copy', { n: picked.length })}
          </button>
        )}
        <button
          ref={cancelRef}
          onClick={onCancel}
          className="rounded border border-ink-700 px-2 py-1.5 text-xs text-ink-400 hover:border-ink-600 hover:text-ink-200"
        >
          {t('routeExport.cancel')}
        </button>
      </div>
    </DialogFrame>
  )
}
