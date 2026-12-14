// ABOUTME: Which image a dungeon's map is drawn from: the full committed map, or the card-sized image the home page shows.
// ABOUTME: The build lists the dungeons that have a map, so one without a map is never asked for.

import cards from 'virtual:map-cards'
import { mapUrl } from './data'

/** `full` for the map a dungeon page pans and zooms, `card` for the strip across a home card. */
export type MapSize = 'full' | 'card'

/**
 * The image of `slug`'s map at `size`, or null for a dungeon `build:maps` wrote no map for — a
 * preview dungeon MDT ships before its art. Asking for a missing map would cost a 404, and React
 * DOM asks twice: it sets an image's `src` when it creates the element and again when it mounts it.
 */
export function mapSrc(slug: string, size: MapSize): string | null {
  if (!Object.hasOwn(cards, slug)) return null
  return size === 'card' ? cards[slug] : mapUrl(slug)
}
