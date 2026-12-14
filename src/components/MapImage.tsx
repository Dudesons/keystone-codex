// ABOUTME: A dungeon's map image, full or card-sized, or a "Map coming" placeholder when the dungeon has none.
// ABOUTME: The build says which dungeons have a map; an image that still fails to load falls back to the placeholder too.

import { useState, type ImgHTMLAttributes } from 'react'
import { useI18n } from '../lib/i18n/context'
import { mapSrc, type MapSize } from '../lib/maps'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'onError'> & {
  slug: string
  size: MapSize
  /** The placeholder's classes: it takes the image's place in whatever layout holds it. */
  comingClassName: string
}

/**
 * A preview dungeon can reach the app before MDT's development branch ships its art, and then
 * `build:maps` writes no image for it. The build knows, so no image is asked for; the image's own
 * `error` stays the fallback for one that is listed but will not load.
 */
export default function MapImage({ slug, size, comingClassName, ...img }: Props) {
  const { t } = useI18n()
  // The slug that failed, not a flag: a component reused for another dungeon tries its map.
  const [failed, setFailed] = useState<string | null>(null)
  const src = mapSrc(slug, size)

  if (src === null || failed === slug) return <div className={comingClassName}>{t('map.coming')}</div>
  return <img {...img} src={src} alt="" onError={() => setFailed(slug)} />
}
