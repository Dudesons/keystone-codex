// ABOUTME: The bar that says which view of a dungeon page is in front on a narrow screen: the map,
// ABOUTME: or a side panel folded into a drawer over it. Renders nothing once every panel docks.

import type { PageMode, View } from '../lib/docking'
import { useI18n } from '../lib/i18n/context'

export default function ViewSwitch({
  mode,
  views,
  front,
  onChoose,
}: {
  mode: PageMode
  /** What to offer, from `switchViews`. Empty once every panel docks. */
  views: View[]
  /** What is in front, from `inFront`. */
  front: View
  onChoose: (view: View) => void
}) {
  const { t } = useI18n()
  if (!views.length) return null

  const label: Record<View, string> = {
    tools: t('view.tools'),
    map: t('view.map'),
    // The right panel takes its page's tab name, the word the header already uses for it.
    panel: t(mode === 'codex' ? 'tab.codex' : 'tab.route'),
  }

  // Buttons that stay pressed rather than a tab list: on a wide screen the panels sit side by
  // side, and a tab list would claim only one of them shows.
  return (
    <div
      role="group"
      aria-label={t('view.label')}
      className="flex shrink-0 gap-1 border-b border-ink-800 bg-ink-900 p-1"
    >
      {views.map((view) => (
        <button
          key={view}
          type="button"
          aria-pressed={view === front}
          onClick={() => onChoose(view)}
          className={`flex-1 rounded px-3 py-1.5 text-xs font-semibold transition ${
            view === front ? 'bg-gold-500/15 text-gold-400' : 'text-ink-400 hover:text-ink-100'
          }`}
        >
          {label[view]}
        </button>
      ))}
    </div>
  )
}
