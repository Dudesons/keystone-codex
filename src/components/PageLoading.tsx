// ABOUTME: What shows while a page's code or its dungeon's data is on its way: one quiet line.
// ABOUTME: Seen on a direct link; in-app navigation keeps the previous page on screen instead.

import { useI18n } from '../lib/i18n/context'

export default function PageLoading() {
  const { t } = useI18n()
  return (
    <p role="status" className="px-6 py-16 text-center text-sm text-ink-400">
      {t('load.loading')}
    </p>
  )
}
