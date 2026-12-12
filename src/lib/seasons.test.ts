// ABOUTME: Tests which season is current and which dungeons are archived, against the real seasons.json.
// ABOUTME: Archive cases run on withCurrentArchived(), since no real archived season exists before Season 3.

import { describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from './data'
import { archivedSeasonOf, archivedSeasons, currentSeason, isArchived, seasonList } from './seasons'
import { withCurrentArchived } from '../test/seasons'

describe('The real season list', () => {
  it('has exactly one current season, and leads with it', () => {
    expect(seasonList.filter((s) => s.status === 'current')).toHaveLength(1)
    expect(seasonList[0].status).toBe('current')
  })

  it('has at most one preview, right after the current season', () => {
    expect(seasonList.filter((s) => s.status === 'preview').length).toBeLessThanOrEqual(1)
    // -1 when there is none, 0 when it sits right after the current season.
    expect(seasonList.slice(1).findIndex((s) => s.status === 'preview')).toBeLessThanOrEqual(0)
  })

  it('lists only dungeons the app carries', () => {
    for (const season of seasonList) {
      for (const slug of season.dungeons) expect(getDungeon(slug), slug).toBeDefined()
    }
  })

  it('accounts for every dungeon in the index', () => {
    const listed = new Set(seasonList.flatMap((s) => s.dungeons))
    for (const d of dungeonList) expect(listed.has(d.slug), d.slug).toBe(true)
  })
})

describe('currentSeason', () => {
  it('is the season marked current', () => {
    expect(currentSeason().status).toBe('current')
  })

  it('refuses a list with no current season', () => {
    expect(() => currentSeason(withCurrentArchived().slice(1))).toThrow(/no current season/)
  })
})

describe('Archived dungeons', () => {
  const seasons = withCurrentArchived()
  const slug = currentSeason().dungeons[0]

  it('reads no dungeon of the real current season as archived', () => {
    for (const s of currentSeason().dungeons) expect(isArchived(s), s).toBe(false)
    expect(archivedSeasonOf(slug)).toBeUndefined()
  })

  it('reads a dungeon no current season lists as archived, under its season', () => {
    expect(isArchived(slug, seasons)).toBe(true)
    expect(archivedSeasonOf(slug, seasons)?.id).toBe(seasons[1].id)
  })

  it('reads a returning dungeon as current again', () => {
    const returning = [{ ...seasons[0], dungeons: [slug] }, seasons[1]]
    expect(isArchived(slug, returning)).toBe(false)
    expect(archivedSeasonOf(slug, returning)).toBeUndefined()
  })

  it('names the most recent archived season a dungeon belonged to', () => {
    const older = { ...seasons[1], id: 'older', number: seasons[1].number - 1 }
    expect(archivedSeasonOf(slug, [seasons[0], seasons[1], older])?.id).toBe(seasons[1].id)
  })

  it('lists the archived seasons in the order given, without the current one', () => {
    expect(archivedSeasons(seasons).map((s) => s.id)).toEqual([seasons[1].id])
  })
})

describe('Provenance', () => {
  it('names the MDT release every dungeon was extracted from', () => {
    for (const d of dungeonList) expect(getDungeon(d.slug)!.mdtVersion, d.slug).toMatch(/^\d+\.\d+/)
  })
})
