// ABOUTME: A season list with the real current season archived, to test archive behaviour before a real archive exists.
// ABOUTME: Only the season wrapped around the dungeons is built here; dungeons, cards and versions are real.

import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'

/**
 * A real season, archived behind an empty current season numbered after it. It defaults to the
 * real current season; a test about content that lives in a particular season (the written tips,
 * say) passes that season, so it keeps finding it once another season has become current.
 *
 * No real archived season exists until Season 3 is extracted. A season is our own format — not
 * an external input like MDT's files or Wowhead's pages, which is what the no-fakes rule guards
 * — so wrapping one around the real dungeons tests the real code on real data. The end-to-end
 * proof on a real archive lands with Season 3 (#64).
 */
export function withCurrentArchived(archive: Season = currentSeason()): Season[] {
  return [
    { id: 'next', expansion: archive.expansion, number: archive.number + 1, status: 'current', dungeons: [] },
    { ...archive, status: 'archived' },
  ]
}
