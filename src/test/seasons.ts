// ABOUTME: A season list with a real season given another status, to test previews and archives whichever seasons the data carries.
// ABOUTME: Only the season wrapped around the dungeons is built here; dungeons, cards and versions are real.

import { currentSeason } from '../lib/seasons'
import type { Season, SeasonStatus } from '../lib/types'

/**
 * A real season, given `status`, behind an empty current season. It defaults to the real current
 * season; a test about content that lives in a particular season (the written tips, say) passes
 * that season, so it keeps finding it once another season has become current.
 *
 * The empty current season is numbered where it would really sit: after an archived season,
 * before a preview. Every season list a test uses starts from it or from the real seasons.
 *
 * Using it keeps these tests true whichever seasons the data carries: a preview or an archive may
 * come and go with a refresh or a promotion. A season is our own format — not an external input
 * like MDT's files or Wowhead's pages, which is what the no-fakes rule guards — so wrapping one
 * around the real dungeons tests the real code on real data. The real preview is proved end to end
 * by `e2e/seasons.spec.ts`.
 */
export function withSeasonAs(
  status: Exclude<SeasonStatus, 'current'>,
  season: Season = currentSeason(),
): Season[] {
  return [
    {
      id: 'stand-in',
      expansion: season.expansion,
      number: status === 'preview' ? season.number - 1 : season.number + 1,
      status: 'current',
      dungeons: [],
    },
    { ...season, status },
  ]
}
