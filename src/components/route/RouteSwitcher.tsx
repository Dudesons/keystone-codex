// ABOUTME: The list of a dungeon's routes, opened from beside the route's name: open another, start a
// ABOUTME: new one, duplicate or delete the current one. Says what was chosen; the route panel acts.

import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n/context'
import type { RouteEntry } from '../../lib/mdt/routeStore'

interface Props {
  entries: RouteEntry[]
  current: string
  /** True during a session: the route on screen is the room's, and is not swapped for another. */
  locked: boolean
  onOpenRoute: (id: string) => void
  onCreate: () => void
  onDuplicate: () => void
  onRemove: () => void
}

const ENTRY_CLASS =
  'block w-full truncate px-3 py-1 text-left text-ink-300 hover:bg-ink-800 hover:text-gold-400 disabled:pointer-events-none disabled:opacity-40'

/**
 * MDT's route list (`Modules/RouteList.lua`) with the entries of its route menu that act on the list
 * (`Modules/Sidebar.lua:416-446`): New, Duplicate and Delete. Rename is the name field beside it.
 *
 * A disclosure, as `PullMenu` is: the button says whether the list is open, and the entries are
 * ordinary buttons reached with Tab. The list is placed against the panel's name row, its nearest
 * positioned ancestor, so it spans the row under it on a desktop and on a phone alike.
 */
export default function RouteSwitcher({
  entries,
  current,
  locked,
  onOpenRoute,
  onCreate,
  onDuplicate,
  onRemove,
}: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  /** Whether *Delete…* was chosen and waits for its answer. */
  const [confirming, setConfirming] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const firstEntry = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  // `shown` hides the list for the render a session starts in; the effect below closes it for good,
  // so it does not come back, and take focus, when the session ends.
  const shown = open && !locked

  const close = () => {
    setOpen(false)
    setConfirming(false)
  }

  useEffect(() => {
    if (locked) close()
  }, [locked])

  // On opening only: a peer's edit re-renders the panel, and must not pull focus back to the top.
  useEffect(() => {
    if (shown) firstEntry.current?.focus()
  }, [shown])

  // Cancel, not Delete: a question answered with Enter deletes nothing.
  useEffect(() => {
    if (confirming) cancel.current?.focus()
  }, [confirming])

  // As `PullMenu`'s: a press anywhere else closes it, heard in the capture phase because the map's
  // drawing surface and note pins stop their presses from travelling on.
  useEffect(() => {
    if (!shown) return
    const onPress = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPress, true)
    return () => document.removeEventListener('pointerdown', onPress, true)
  }, [shown])

  // The chosen entry unmounts with the list, which would drop focus to the page: it goes back to the button.
  const choose = (act: () => void) => {
    close()
    toggle.current?.focus()
    act()
  }

  const currentName = entries.find((e) => e.id === current)?.name ?? ''

  return (
    <div
      ref={wrapper}
      className="flex"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !shown) return
        // Kept from the page, whose own Escape drops the map's tool and selection.
        e.stopPropagation()
        close()
        toggle.current?.focus()
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-label={t('routes.toggle')}
        aria-expanded={shown}
        disabled={locked}
        title={locked ? t('routes.locked') : t('routes.toggle')}
        onClick={() => (shown ? close() : setOpen(true))}
        className="shrink-0 rounded border border-ink-700 bg-ink-900 px-2 text-xs text-ink-300 tabular-nums hover:border-gold-500 hover:text-gold-400 disabled:opacity-40 disabled:hover:border-ink-700 disabled:hover:text-ink-300"
      >
        {entries.length} ▾
      </button>
      {shown && (
        <div
          data-testid="route-list"
          className="absolute inset-x-0 top-full z-20 mt-1 rounded border border-ink-700 bg-ink-900 py-1 text-xs shadow-lg"
        >
          {entries.map((entry, k) => (
            <button
              key={entry.id}
              ref={k === 0 ? firstEntry : undefined}
              type="button"
              aria-current={entry.id === current ? 'true' : undefined}
              className={ENTRY_CLASS}
              // The route already open has nothing to open: calling for it would move the reader's pull.
              onClick={() =>
                choose(() => {
                  if (entry.id !== current) onOpenRoute(entry.id)
                })
              }
            >
              <span aria-hidden="true" className="inline-block w-4 text-gold-400">
                {entry.id === current ? '✓' : ''}
              </span>
              {entry.name}
            </button>
          ))}
          <hr className="my-1 border-ink-700" />
          {confirming ? (
            <div className="px-3 py-1">
              <p className="text-ink-300">{t('routes.deleteQuestion', { name: currentName })}</p>
              <div className="mt-1.5 flex gap-2">
                <button
                  type="button"
                  className="rounded border border-threat-lethal/60 px-2 py-1 text-threat-lethal hover:bg-threat-lethal/10"
                  onClick={() => choose(onRemove)}
                >
                  {t('common.delete')}
                </button>
                <button
                  ref={cancel}
                  type="button"
                  className="rounded border border-ink-700 px-2 py-1 text-ink-400 hover:text-ink-200"
                  onClick={() => choose(() => {})}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" className={ENTRY_CLASS} onClick={() => choose(onCreate)}>
                {t('routes.create')}
              </button>
              <button type="button" className={ENTRY_CLASS} onClick={() => choose(onDuplicate)}>
                {t('routes.duplicate')}
              </button>
              <button
                type="button"
                className={ENTRY_CLASS}
                disabled={entries.length < 2}
                onClick={() => setConfirming(true)}
              >
                {t('routes.delete')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
