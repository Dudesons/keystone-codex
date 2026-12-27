// ABOUTME: The Reload button shown when a page or the search palette's index would not load, and when a page threw.
// ABOUTME: Reloads the window unless its caller hands it a recorder, which only a test does.

import { useI18n } from '../lib/i18n/context'

export default function ReloadButton({ onReload = () => window.location.reload() }: { onReload?: () => void }) {
  const { t } = useI18n()
  return (
    <button
      onClick={onReload}
      className="mt-4 rounded border border-gold-500/60 bg-gold-500/10 px-3 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20"
    >
      {t('load.reload')}
    </button>
  )
}
