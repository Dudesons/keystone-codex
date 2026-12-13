// ABOUTME: A dungeon's map image, or a "Map coming" placeholder once the image fails to load.
// ABOUTME: No file records which maps exist: the browser's failed load is the one fact that decides.

import { useState, type ImgHTMLAttributes } from 'react'
import { mapUrl } from '../lib/data'
import { useI18n } from '../lib/i18n/context'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'onError'> & {
  slug: string
  /** The placeholder's classes: it takes the image's place in whatever layout holds it. */
  comingClassName: string
}

/**
 * A preview dungeon can reach the app before MDT's development branch ships its art, and then
 * `build:maps` writes no image for it. The image's own `error` is what notices.
 */
export default function MapImage({ slug, comingClassName, ...img }: Props) {
  const { t } = useI18n()
  // The slug that failed, not a flag: a component reused for another dungeon tries its map.
  const [failed, setFailed] = useState<string | null>(null)

  if (failed === slug) return <div className={comingClassName}>{t('map.coming')}</div>
  return <img {...img} src={mapUrl(slug)} alt="" onError={() => setFailed(slug)} />
}
