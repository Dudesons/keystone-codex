// ABOUTME: A mob's trap sentence on the briefing page, its damage at the key level of the page.
// ABOUTME: Shared by BossStrip, MobTable and TrapList, which lay it out differently.

import { writtenAtLevel } from '../../lib/damage'
import { getLookup } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import { useKeystone } from '../../lib/keyLevel'

export default function TrapText({
  slug,
  npcId,
  html,
  className,
}: {
  slug: string
  npcId: number
  /** Authored markdown, already inline-rendered by the derivation. */
  html: string
  className: string
}) {
  const { locale } = useI18n()
  const keystone = useKeystone()
  // The derivation takes its mobs from this very lookup.
  const enemy = getLookup(slug)!.enemyById.get(npcId)!

  return <p className={className} dangerouslySetInnerHTML={{ __html: writtenAtLevel(html, enemy, keystone, locale) }} />
}
