// ABOUTME: The seasons the codex carries, read from seasons.json: current, preview or archived, and which one a page shows.
// ABOUTME: Every function takes the season list, defaulting to the real one, so each status is testable.

/**
 * Seasons.
 *
 * A season is **current**, the **preview** of the next one, or **archived**: exactly one is
 * current, at most one is a preview. `seasons.json` is written by `scripts/extract-mdt.mjs` in that
 * order — the current season, the preview, then the archived ones, most recent first.
 *
 * A dungeon belongs to the first season listing it in that order, so a dungeon that comes back in
 * a later season is current again with nothing else to do.
 *
 * Each function takes the list as a parameter only so that tests can give the real season another
 * status before a real preview or archive exists; the app always passes nothing.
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

/**
 * The season a dungeon belongs to, for its banner and its way back: the current season if it
 * lists the dungeon, otherwise the preview if that lists it, otherwise the most recent archived
 * season listing it.
 */
export function seasonOf(slug: string, seasons: Season[] = seasonList): Season | undefined {
  const listing = seasons.filter((s) => s.dungeons.includes(slug))
  return (
    listing.find((s) => s.status === 'current') ??
    listing.find((s) => s.status === 'preview') ??
    // seasons.json lists the archived seasons most recent first.
    listing.find((s) => s.status === 'archived')
  )
}

/**
 * The season a page shows for its `?season=` parameter. Without one, or with an id that names no
 * season — a typo, a link to a season since dropped — the page shows the current season.
 */
export function seasonFromParam(id: string | null, seasons: Season[] = seasonList): Season {
  return seasons.find((s) => s.id === id) ?? currentSeason(seasons)
}

/**
 * The search part of an address showing this season. The current season never carries the
 * parameter, so every link written before the picker existed still leads where it did.
 */
export function seasonSearch(season: Season): string {
  return season.status === 'current' ? '' : `?season=${season.id}`
}
