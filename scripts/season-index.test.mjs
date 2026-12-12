// ABOUTME: Tests the dungeon and season index builder against the real extracted dungeons.
// ABOUTME: Only the season lists around them are built here; the dungeons are the committed ones.

import { describe, expect, it } from 'vitest'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import {
  buildSeasonIndex,
  currentRows,
  findOrphans,
  orderSeasons,
  summaryRow,
  validateSeasons,
} from './season-index.mjs'

/** The committed dungeons, by the MDT file each was extracted from. */
const dungeons = readGeneratedDungeons()
const byFile = new Map(dungeons.map((d) => [d.file, d]))
const files = dungeons.map((d) => d.file)
const slugOf = (file) => byFile.get(file).slug

/** A season over real files; only the wrapper is ours. */
const season = (id, number, dungeonFiles) => ({
  id,
  expansion: 'Midnight',
  number,
  mdtFolder: 'Midnight',
  dungeons: dungeonFiles,
})

describe('readGeneratedDungeons', () => {
  it('finds every extracted dungeon, each naming the file it came from', () => {
    expect(dungeons.length).toBeGreaterThan(2)
    for (const d of dungeons) {
      expect(d.slug).toBeTruthy()
      expect(d.file).toBeTruthy()
      expect(Array.isArray(d.enemies)).toBe(true)
    }
  })
})

describe('validateSeasons', () => {
  it('accepts a well-formed list', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a')).not.toThrow()
  })

  it('refuses a current season that names no season', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'b')).toThrow(/CURRENT_SEASON is "b"/)
  })

  it('refuses two seasons sharing an id', () => {
    expect(() => validateSeasons([season('a', 1, files), season('a', 2, files)], 'a')).toThrow(
      /share the id "a"/,
    )
  })

  it('refuses a season listing one file twice', () => {
    expect(() => validateSeasons([season('a', 1, [files[0], files[0]])], 'a')).toThrow(
      new RegExp(`lists ${files[0]} twice`),
    )
  })
})

describe('orderSeasons', () => {
  it('puts the current season first, then the others most recent first', () => {
    const list = [season('s1', 1, []), season('s2', 2, []), season('s3', 3, [])]
    expect(orderSeasons(list, 's2').map((s) => s.id)).toEqual(['s2', 's3', 's1'])
  })
})

describe('summaryRow', () => {
  it('summarises a dungeon in the shape dungeons.json has always had', () => {
    const row = summaryRow(dungeons[0])
    expect(Object.keys(row)).toEqual([
      'slug',
      'englishName',
      'mdtIndex',
      'mapID',
      'totalCount',
      'bosses',
      'mobCount',
      'packCount',
      'textureFolder',
    ])
    expect(row.mobCount).toBe(dungeons[0].enemies.length)
  })
})

describe('buildSeasonIndex', () => {
  const [a, b, c, ...rest] = files

  it('lists the current season first, in its own order', () => {
    const { index } = buildSeasonIndex(
      [season('old', 1, [c, ...rest]), season('new', 2, [b, a])],
      'new',
      byFile,
    )
    expect(index.map((r) => r.slug).slice(0, 2)).toEqual([slugOf(b), slugOf(a)])
    expect(index).toHaveLength(files.length)
  })

  it('writes one row per season, current first, naming dungeons by slug', () => {
    const { seasons } = buildSeasonIndex([season('old', 1, [c]), season('new', 2, [a, b])], 'new', byFile)
    expect(seasons).toEqual([
      { id: 'new', expansion: 'Midnight', number: 2, current: true, dungeons: [slugOf(a), slugOf(b)] },
      { id: 'old', expansion: 'Midnight', number: 1, current: false, dungeons: [slugOf(c)] },
    ])
  })

  it('keeps one entry for a dungeon two seasons share, and lists it in both', () => {
    const built = buildSeasonIndex([season('old', 1, [a, b]), season('new', 2, [b, c])], 'new', byFile)
    expect(built.index.map((r) => r.slug)).toEqual([slugOf(b), slugOf(c), slugOf(a)])
    expect(built.seasons[1].dungeons).toEqual([slugOf(a), slugOf(b)])
  })

  it('refuses an archived season whose dungeon file is gone', () => {
    expect(() =>
      buildSeasonIndex([season('old', 1, ['NoSuchDungeon']), season('new', 2, [a])], 'new', byFile),
    ).toThrow(/Season "old" lists NoSuchDungeon/)
  })

  it('refuses two dungeons that share an MDT index', () => {
    const original = byFile.get(a)
    const withTwin = new Map([...byFile, ['Twin', { ...original, slug: 'twin', file: 'Twin' }]])
    expect(() => buildSeasonIndex([season('s', 1, [a, 'Twin'])], 's', withTwin)).toThrow(
      new RegExp(`share MDT index ${original.mdtIndex}`),
    )
  })

  it('validates the season list before reading it', () => {
    expect(() => buildSeasonIndex([season('a', 1, [a])], 'nope', byFile)).toThrow(/CURRENT_SEASON/)
  })
})

describe('findOrphans', () => {
  it('names a dungeon whose file no season lists', () => {
    const [first, ...others] = files
    expect(findOrphans(dungeons, [season('s', 1, others)])).toEqual([slugOf(first)])
  })

  it('names nothing when every file is listed', () => {
    expect(findOrphans(dungeons, [season('s', 1, files)])).toEqual([])
  })
})

describe('currentRows', () => {
  it('keeps the current season’s rows only, in index order', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('new', 2, [files[0], files[1]])],
      'new',
      byFile,
    )
    expect(currentRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })
})
