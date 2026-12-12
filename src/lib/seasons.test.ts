// ABOUTME: Tests which season is current, which one a dungeon belongs to and which one an address shows.
// ABOUTME: Preview and archive cases run on withSeasonAs(), since no real preview or archive exists before Season 3.

import { describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from './data'
import {
  archivedSeasonOf,
  archivedSeasons,
  currentSeason,
  isArchived,
  seasonFromParam,
  seasonList,
  seasonOf,
  seasonSearch,
} from './seasons'
import { withSeasonAs } from '../test/seasons'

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
    expect(() => currentSeason(withSeasonAs('archived').slice(1))).toThrow(/no current season/)
  })
})

describe('Archived dungeons', () => {
  const seasons = withSeasonAs('archived')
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

describe('seasonOf', () => {
  const slug = currentSeason().dungeons[0]

  it('reads a dungeon of the real current season as current', () => {
    expect(seasonOf(slug)).toBe(currentSeason())
  })

  it('reads a dungeon only the preview lists as the preview’s', () => {
    const seasons = withSeasonAs('preview')
    expect(seasonOf(slug, seasons)).toBe(seasons[1])
  })

  it('reads a dungeon only an archived season lists as that season’s', () => {
    const seasons = withSeasonAs('archived')
    expect(seasonOf(slug, seasons)).toBe(seasons[1])
  })

  it('reads a returning dungeon as the current season’s, whatever else lists it', () => {
    for (const status of ['preview', 'archived'] as const) {
      const [standIn, other] = withSeasonAs(status)
      const returning = { ...standIn, dungeons: [slug] }
      expect(seasonOf(slug, [returning, other]), status).toBe(returning)
    }
  })

  it('prefers the preview to an archived season listing the same dungeon', () => {
    const [standIn, archived] = withSeasonAs('archived')
    const preview = { ...archived, id: 'preview', number: standIn.number + 1, status: 'preview' as const }
    expect(seasonOf(slug, [standIn, preview, archived])).toBe(preview)
  })

  it('names the most recent archived season a dungeon belonged to', () => {
    const [standIn, archived] = withSeasonAs('archived')
    const older = { ...archived, id: 'older', number: archived.number - 1 }
    expect(seasonOf(slug, [standIn, archived, older])).toBe(archived)
  })

  it('names no season for a dungeon no season lists', () => {
    expect(seasonOf('no-such-dungeon')).toBeUndefined()
  })
})

describe('seasonFromParam', () => {
  const seasons = withSeasonAs('archived')

  it('shows the current season without a parameter', () => {
    expect(seasonFromParam(null, seasons)).toBe(seasons[0])
  })

  it('shows the season the parameter names', () => {
    expect(seasonFromParam(seasons[1].id, seasons)).toBe(seasons[1])
  })

  it('falls back to the current season on an id that names none', () => {
    expect(seasonFromParam('no-such-season', seasons)).toBe(seasons[0])
  })
})

describe('seasonSearch', () => {
  it('leaves the current season’s address bare, so older links keep working', () => {
    expect(seasonSearch(currentSeason())).toBe('')
  })

  it('names any other season in the address', () => {
    for (const status of ['preview', 'archived'] as const) {
      const season = withSeasonAs(status)[1]
      expect(seasonSearch(season), status).toBe(`?season=${season.id}`)
    }
  })
})

describe('withSeasonAs', () => {
  it('puts an archived season behind an empty current season numbered after it', () => {
    const [standIn, archived] = withSeasonAs('archived')
    expect(standIn).toMatchObject({ status: 'current', dungeons: [], number: currentSeason().number + 1 })
    expect(archived).toEqual({ ...currentSeason(), status: 'archived' })
  })

  it('puts a preview behind an empty current season numbered before it', () => {
    const [standIn, preview] = withSeasonAs('preview')
    expect(standIn).toMatchObject({ status: 'current', dungeons: [], number: currentSeason().number - 1 })
    expect(preview).toEqual({ ...currentSeason(), status: 'preview' })
  })
})

describe('Provenance', () => {
  it('names the MDT release every dungeon was extracted from', () => {
    for (const d of dungeonList) expect(getDungeon(d.slug)!.mdtVersion, d.slug).toMatch(/^\d+\.\d+/)
  })
})
