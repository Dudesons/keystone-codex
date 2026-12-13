// ABOUTME: The sentence a dungeon's overview and codex show when MDT lists no mob for it yet.
// ABOUTME: MDT's development branch lists a preview dungeon before populating it; a dungeon with mobs shows nothing.

import { useI18n } from '../lib/i18n/context'
import type { Dungeon } from '../lib/types'

export default function NoMobsYet({ dungeon }: { dungeon: Dungeon }) {
  const { t } = useI18n()
  if (dungeon.enemies.length > 0) return null
  return <p className="mb-8 text-sm text-ink-400">{t('dungeon.noMobs')}</p>
}
