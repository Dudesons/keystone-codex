// ABOUTME: The last line of a mob's card: a link to the issue form where a reader proposes a tip or a correction for that mob.
// ABOUTME: On an unwritten card it says so first, and adds a link to the contributor guide in the reader's language.

import type { Enemy } from '../../lib/types'
import { dungeonName, getNpcLabel } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import { guideUrl, tipFormUrl } from '../../lib/repository'

interface Props {
  slug: string
  enemy: Enemy
  /** No file, or a file holding no judgement yet: the card shows MDT's data alone. */
  unwritten: boolean
}

export default function CardFeedback({ slug, enemy, unwritten }: Props) {
  const { t, locale } = useI18n()
  // Each name as the reader sees it, then the key that does not change with the language: a
  // maintainer finds the mob whatever language the form was opened from.
  const form = tipFormUrl({
    dungeon: `${dungeonName(slug, locale)} (${slug})`,
    mob: `${getNpcLabel(enemy, locale).name} (${enemy.id})`,
  })

  return (
    <p data-card-feedback className="border-t border-ink-700 px-3 py-2 text-xs text-ink-400">
      {unwritten && <>{t('mob.unwritten')} </>}
      <a className="underline decoration-ink-600 hover:text-gold-400" href={form} target="_blank" rel="noreferrer">
        {t('mob.propose')}
      </a>
      {unwritten && (
        <>
          {' · '}
          <a
            className="underline decoration-ink-600 hover:text-gold-400"
            href={guideUrl(locale)}
            target="_blank"
            rel="noreferrer"
          >
            {t('mob.writeIt')}
          </a>
        </>
      )}
    </p>
  )
}
