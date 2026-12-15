// ABOUTME: A pull's menu: insert beside it, merge or clear it, or act on every pull selected with it.
// ABOUTME: Says only which entry was chosen; the route panel decides what each one does.

import { useEffect, useRef } from 'react'
import { useI18n } from '../../lib/i18n/context'

export type PullMenuAction = 'insertBefore' | 'insertAfter' | 'mergeUp' | 'mergeDown' | 'merge' | 'clear' | 'delete'

interface Props {
  /** The pull's position in the route, from 0. */
  index: number
  /** How many pulls the route holds: the last one has nothing below it to merge into. */
  count: number
  /** Whether the menu acts on several selected pulls, this one among them. */
  several: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onAction: (action: PullMenuAction) => void
}

const ENTRY_CLASS =
  'block w-full whitespace-nowrap px-3 py-1 text-left text-ink-300 hover:bg-ink-800 hover:text-gold-400'

/**
 * MDT's pull menu (`Modules/SidebarModel.lua:376-403`). For one pull, it leaves out what the row's
 * footer already carries: Move up, Move down and Delete are buttons there. For several selected
 * pulls, it is MDT's shorter list, Delete included, since the row's button deletes its own row. Reset
 * Preset is in neither: it is the import section's Clear.
 *
 * A disclosure rather than an ARIA menu: the button says whether the list is open, and the entries
 * are ordinary buttons reached with Tab. `role="menu"` would promise navigation by arrow keys.
 *
 * The open state belongs to the route panel, so that opening one row's menu closes another's.
 */
export default function PullMenu({ index, count, several, open, onOpenChange, onAction }: Props) {
  const { t } = useI18n()
  const wrapper = useRef<HTMLSpanElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const firstEntry = useRef<HTMLButtonElement>(null)

  // On opening only: a peer's edit re-renders the panel, and must not pull focus back to the top.
  useEffect(() => {
    if (open) firstEntry.current?.focus()
  }, [open])

  // A press anywhere else closes it. A press on its own button does not: that button's click
  // toggles it closed by itself. Heard in the capture phase: the map's drawing surface and note
  // pins stop their presses from travelling on, which a bubble-phase listener would never hear.
  useEffect(() => {
    if (!open) return
    const onPress = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPress, true)
    return () => document.removeEventListener('pointerdown', onPress, true)
  }, [open, onOpenChange])

  type Entry = { action: PullMenuAction; label: string }
  // MDT leaves out a merge with no neighbour to merge into (`SidebarModel.lua:390-397`).
  const merges: Entry[] = several
    ? [{ action: 'merge', label: t('route.merge') }]
    : [
        ...(index > 0 ? [{ action: 'mergeUp' as const, label: t('route.mergeUp') }] : []),
        ...(index < count - 1 ? [{ action: 'mergeDown' as const, label: t('route.mergeDown') }] : []),
      ]
  const entries: Entry[] = [
    { action: 'insertBefore', label: t('route.insertBefore') },
    { action: 'insertAfter', label: t('route.insertAfter') },
    ...merges,
  ]
  /** Below the line: what empties pulls, or takes them off the route. */
  const removals: Entry[] = several
    ? [
        { action: 'clear', label: t('route.clearPulls') },
        { action: 'delete', label: t('common.delete') },
      ]
    : [{ action: 'clear', label: t('route.clearPull') }]

  // The chosen entry unmounts, which would drop focus to the page: it goes back to the button.
  const choose = (action: PullMenuAction) => {
    onOpenChange(false)
    toggle.current?.focus()
    onAction(action)
  }

  return (
    <span
      ref={wrapper}
      className="relative"
      // The row selects its pull on a click; nothing in here is a click on the row.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        // Kept from the page, whose own Escape drops the map's tool and selection.
        e.stopPropagation()
        onOpenChange(false)
        toggle.current?.focus()
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-label={t('route.pullActions')}
        aria-expanded={open}
        title={t('route.pullActions')}
        className="rounded px-1 text-ink-600 hover:text-gold-400"
        onClick={() => onOpenChange(!open)}
      >
        ⋯
      </button>
      {open && (
        <div
          data-testid="pull-menu"
          className="absolute right-0 top-full z-20 mt-1 rounded border border-ink-700 bg-ink-900 py-1 text-xs shadow-lg"
        >
          {entries.map(({ action, label }, k) => (
            <button
              key={action}
              ref={k === 0 ? firstEntry : undefined}
              type="button"
              className={ENTRY_CLASS}
              onClick={() => choose(action)}
            >
              {label}
            </button>
          ))}
          <hr className="my-1 border-ink-700" />
          {removals.map(({ action, label }) => (
            <button key={action} type="button" className={ENTRY_CLASS} onClick={() => choose(action)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
