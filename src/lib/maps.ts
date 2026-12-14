// ABOUTME: Which image a dungeon's map is drawn from: the full committed map, or the card-sized image the home page shows.
// ABOUTME: The build lists the dungeons that have a map, so one without a map is never asked for.

import cards from 'virtual:map-cards'
import { mapUrl } from './data'

/** `full` for the map a dungeon page pans and zooms, `card` for the strip across a home card. */
export type MapSize = 'full' | 'card'

/**
 * The image of `slug`'s map at `size`, or null for a dungeon `build:maps` wrote no map for — a
 * preview dungeon MDT ships before its art. Asking for a missing map costs a failed request, two
 * on a dungeon page: React DOM sets an image's `src` when it creates the element and again when it
 * mounts it, and while a map that loaded comes back from the browser's cache, a failed one is asked
 * for again. A home card's lazy image asked once.
 */
export function mapSrc(slug: string, size: MapSize): string | null {
  if (!Object.hasOwn(cards, slug)) return null
  return size === 'card' ? cards[slug] : mapUrl(slug)
}
