// ABOUTME: The row of buttons a reader picks spell tags with, above a page's spell chips.
// ABOUTME: One button per tag the page shows or the pick holds; the chips outside the pick dim themselves.

import { useId } from 'react'
import { useI18n } from '../../lib/i18n/context'
import { tagsToOffer, type Chip } from '../../lib/tagFilter'
import { useTagPick } from '../../lib/tagPick'
import { TagBadge } from '../codex/Badges'

/**
 * A button is the tag's own badge, so the row reads as a key to the chips under it. With nothing
 * picked every badge is drawn as on a chip; once a tag is picked it is ringed and the others dim,
 * as the chips do.
 */
export default function TagFilter({ spells, className = '' }: { spells: Chip[]; className?: string }) {
  const { t } = useI18n()
  const { pick, toggle } = useTagPick()
  const tags = tagsToOffer(spells, pick)
  const labelId = useId()
  if (!tags.length) return null

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={`flex flex-wrap items-center gap-1.5 ${className}`}
    >
      <span id={labelId} className="text-[11px] text-ink-400">
        {t('tagFilter.label')}
      </span>
      {tags.map((tag) => {
        const pressed = pick.has(tag)
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={pressed}
            onClick={() => toggle(tag)}
            className={`flex rounded ${
              pressed ? 'ring-1 ring-ink-200' : pick.size ? 'opacity-40 hover:opacity-100' : 'hover:opacity-80'
            }`}
          >
            <TagBadge tag={tag} />
          </button>
        )
      })}
    </div>
  )
}
