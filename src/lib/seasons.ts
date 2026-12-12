// ABOUTME: The seasons the codex carries, read from seasons.json: which is current, which dungeons are archived.
// ABOUTME: Every function takes the season list, defaulting to the real one, so archive behaviour is testable.

/**
 * Seasons.
 *
 * A dungeon is **archived** when the current season does not list it — so a dungeon that comes
 * back in a later season is current again with nothing else to do. `seasons.json` is written by
 * `scripts/extract-mdt.mjs`: the current season first, then the preview, then the archived ones,
 * most recent first.
 *
 * Each function takes the list as a parameter only so that tests can archive the real current
 * season before a real archive exists; the app always passes nothing.
 */

import seasonData from '../data/generated/seasons.json'
import type { Season } from './types'

export const seasonList = seasonData as Season[]

export function currentSeason(seasons: Season[] = seasonList): Season {
  const current = seasons.find((s) => s.status === 'current')
  if (!current) throw new Error('The season list has no current season.')
  return current
}

/** The archived seasons, in the order given — most recent first, from seasons.json. */
export function archivedSeasons(seasons: Season[] = seasonList): Season[] {
  return seasons.filter((s) => s.status === 'archived')
}

export function isArchived(slug: string, seasons: Season[] = seasonList): boolean {
  return !currentSeason(seasons).dungeons.includes(slug)
}

/** The most recent archived season listing this dungeon; nothing when the dungeon is current. */
export function archivedSeasonOf(slug: string, seasons: Season[] = seasonList): Season | undefined {
  if (!isArchived(slug, seasons)) return undefined
  return archivedSeasons(seasons).find((s) => s.dungeons.includes(slug))
}
