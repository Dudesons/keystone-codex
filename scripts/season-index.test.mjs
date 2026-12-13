// ABOUTME: Tests the dungeon and season index builder against the real extracted dungeons.
// ABOUTME: Only the season lists around them are built here; the dungeons are the committed ones.

import { describe, expect, it } from 'vitest'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import {
  buildSeasonIndex,
  extractedRows,
  findOrphans,
  orderSeasons,
  previewRelease,
  seasonSources,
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

  it('accepts a list with no preview', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a', null)).not.toThrow()
  })

  it('refuses a preview season that names no season', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a', 'b')).toThrow(/PREVIEW_SEASON is "b"/)
  })

  it('refuses a preview season that is the current one', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a', 'a')).toThrow(
      /PREVIEW_SEASON and CURRENT_SEASON are both "a"/,
    )
  })
})

describe('orderSeasons', () => {
  it('puts the current season first, then the others most recent first', () => {
    const list = [season('s1', 1, []), season('s2', 2, []), season('s3', 3, [])]
    expect(orderSeasons(list, 's2').map((s) => s.id)).toEqual(['s2', 's3', 's1'])
  })

  it('puts the preview right after the current season, wherever the list declares it', () => {
    const list = [season('s1', 1, []), season('s2', 2, []), season('s3', 3, [])]
    expect(orderSeasons(list, 's3', 's1').map((s) => s.id)).toEqual(['s3', 's1', 's2'])
  })
})

describe('seasonSources', () => {
  const [a, b, c] = files
  const list = [season('old', 1, [c]), season('now', 2, [a]), season('next', 3, [b])]
  const committedFiles = new Set(files)

  it('reads the current season from MDT_PATH and every other season from its committed files', () => {
    expect(seasonSources(list, 'now', null, { previewPath: null, committedFiles })).toEqual([
      { id: 'now', source: 'MDT_PATH', files: [a] },
      { id: 'next', source: 'committed', files: [] },
      { id: 'old', source: 'committed', files: [] },
    ])
  })

  it('reads the preview from MDT_PREVIEW_PATH when a checkout is given', () => {
    expect(seasonSources(list, 'now', 'next', { previewPath: '/checkout', committedFiles })).toEqual([
      { id: 'now', source: 'MDT_PATH', files: [a] },
      { id: 'next', source: 'MDT_PREVIEW_PATH', files: [b] },
      { id: 'old', source: 'committed', files: [] },
    ])
  })

  it('rebuilds the preview from its committed files when no checkout is given', () => {
    expect(seasonSources(list, 'now', 'next', { previewPath: null, committedFiles })[1]).toEqual({
      id: 'next',
      source: 'committed',
      files: [],
    })
  })

  it('names MDT_PREVIEW_PATH when the preview has neither a checkout nor a committed file', () => {
    const withNew = [season('now', 2, [a]), season('next', 3, [b, 'NoSuchDungeon'])]
    expect(() => seasonSources(withNew, 'now', 'next', { previewPath: null, committedFiles })).toThrow(
      /lists NoSuchDungeon[\s\S]*MDT_PREVIEW_PATH/,
    )
  })

  /** Preview data never replaces current data: a file both list is read once, from MDT_PATH. */
  it('reads a file the current season and the preview share from MDT_PATH only', () => {
    const sharing = [season('now', 2, [a, b]), season('next', 3, [b, c])]
    expect(seasonSources(sharing, 'now', 'next', { previewPath: '/checkout', committedFiles })).toEqual([
      { id: 'now', source: 'MDT_PATH', files: [a, b] },
      { id: 'next', source: 'MDT_PREVIEW_PATH', files: [c] },
    ])
  })

  it('asks no committed file of a dungeon the current season reads anyway', () => {
    const sharing = [season('now', 2, [a, 'Fresh']), season('next', 3, ['Fresh'])]
    expect(() =>
      seasonSources(sharing, 'now', 'next', { previewPath: null, committedFiles }),
    ).not.toThrow()
  })
})

describe('summaryRow', () => {
  /** A dungeon as an archived season froze it, before names were read from MDT's locale files. */
  const frozen = { ...dungeons[0], text: undefined }
  const named = { ...dungeons[0], text: { en: { name: 'Named' }, fr: { name: 'Nommé' } } }

  it('summarises a dungeon in the shape dungeons.json has always had', () => {
    const row = summaryRow(frozen)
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

  it('carries the dungeon’s name in every language beside englishName', () => {
    const row = summaryRow(named)
    expect(Object.keys(row).slice(0, 3)).toEqual(['slug', 'englishName', 'text'])
    expect(row.text).toEqual(named.text)
  })
})

describe('buildSeasonIndex', () => {
  const [a, b, c, ...rest] = files

  it('lists the current season first, in its own order', () => {
    const { index } = buildSeasonIndex(
      [season('old', 1, [c, ...rest]), season('new', 2, [b, a])],
      'new',
      null,
      byFile,
    )
    expect(index.map((r) => r.slug).slice(0, 2)).toEqual([slugOf(b), slugOf(a)])
    expect(index).toHaveLength(files.length)
  })

  it('writes one row per season, current first, naming dungeons by slug', () => {
    const { seasons } = buildSeasonIndex([season('old', 1, [c]), season('new', 2, [a, b])], 'new', null, byFile)
    expect(seasons).toEqual([
      { id: 'new', expansion: 'Midnight', number: 2, status: 'current', dungeons: [slugOf(a), slugOf(b)] },
      { id: 'old', expansion: 'Midnight', number: 1, status: 'archived', dungeons: [slugOf(c)] },
    ])
  })

  it('writes the preview right after the current season, rows and dungeons alike', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [c]), season('now', 2, [a]), season('next', 3, [b])],
      'now',
      'next',
      byFile,
    )
    expect(seasons.map((s) => [s.id, s.status])).toEqual([
      ['now', 'current'],
      ['next', 'preview'],
      ['old', 'archived'],
    ])
    expect(index.map((r) => r.slug)).toEqual([slugOf(a), slugOf(b), slugOf(c)])
  })

  it('indexes a file the current season and the preview share once, where the current season lists it', () => {
    const built = buildSeasonIndex([season('now', 2, [a, b]), season('next', 3, [b, c])], 'now', 'next', byFile)
    expect(built.index.map((r) => r.slug)).toEqual([slugOf(a), slugOf(b), slugOf(c)])
    expect(built.seasons[1].dungeons).toEqual([slugOf(b), slugOf(c)])
  })

  it('keeps one entry for a dungeon two seasons share, and lists it in both', () => {
    const built = buildSeasonIndex([season('old', 1, [a, b]), season('new', 2, [b, c])], 'new', null, byFile)
    expect(built.index.map((r) => r.slug)).toEqual([slugOf(b), slugOf(c), slugOf(a)])
    expect(built.seasons[1].dungeons).toEqual([slugOf(a), slugOf(b)])
  })

  it('refuses an archived season whose dungeon file is gone', () => {
    expect(() =>
      buildSeasonIndex([season('old', 1, ['NoSuchDungeon']), season('new', 2, [a])], 'new', null, byFile),
    ).toThrow(/Season "old" lists NoSuchDungeon/)
  })

  it('refuses two dungeons that share an MDT index', () => {
    const original = byFile.get(a)
    const withTwin = new Map([...byFile, ['Twin', { ...original, slug: 'twin', file: 'Twin' }]])
    expect(() => buildSeasonIndex([season('s', 1, [a, 'Twin'])], 's', null, withTwin)).toThrow(
      new RegExp(`share MDT index ${original.mdtIndex}`),
    )
  })

  it('validates the season list before reading it', () => {
    expect(() => buildSeasonIndex([season('a', 1, [a])], 'nope', null, byFile)).toThrow(/CURRENT_SEASON/)
    expect(() => buildSeasonIndex([season('a', 1, [a])], 'a', 'nope', byFile)).toThrow(/PREVIEW_SEASON/)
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

describe('extractedRows', () => {
  it('keeps the current season’s and the preview’s rows, in index order, and no archived one', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('now', 2, [files[0]]), season('next', 3, [files[1]])],
      'now',
      'next',
      byFile,
    )
    expect(extractedRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })

  it('keeps the current season’s rows alone when there is no preview', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('new', 2, [files[0], files[1]])],
      'new',
      null,
      byFile,
    )
    expect(extractedRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })
})

describe('previewRelease', () => {
  const [a, b, c] = files
  /** The real dungeons, with one of them extracted from a development version: only that field is ours. */
  const withDevBuild = (file) => new Map(byFile).set(file, { ...byFile.get(file), mdtVersion: '6.4.0-alpha1' })

  it('is null when no preview is declared', () => {
    expect(previewRelease([season('cur', 2, [a])], 'cur', null, byFile)).toBeNull()
  })

  it('names the version the preview’s own dungeons were extracted from', () => {
    const seasons = [season('cur', 2, [a]), season('next', 3, [b, c])]
    expect(previewRelease(seasons, 'cur', 'next', withDevBuild(b))).toEqual({ version: '6.4.0-alpha1' })
  })

  it('looks past a file the current season shares, which was read from the release', () => {
    const seasons = [season('cur', 2, [a]), season('next', 3, [a, b])]
    expect(previewRelease(seasons, 'cur', 'next', withDevBuild(b))).toEqual({ version: '6.4.0-alpha1' })
  })

  it('is null when every file of the preview is one the current season lists', () => {
    const seasons = [season('cur', 2, [a, b]), season('next', 3, [b])]
    expect(previewRelease(seasons, 'cur', 'next', byFile)).toBeNull()
  })
})
