// ABOUTME: Checks the committed indexes against the committed dungeon files and the season list.
// ABOUTME: A hand edit, or an extraction that skipped its index, fails here rather than on the site.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CURRENT_SEASON, GENERATED_DIR, PREVIEW_SEASON, SEASONS } from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { buildSeasonIndex, findOrphans } from './season-index.mjs'

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(GENERATED_DIR, name), 'utf8'))
const dungeons = readGeneratedDungeons()

describe('The committed indexes', () => {
  it('are what the season list and the dungeon files rebuild', () => {
    const built = buildSeasonIndex(
      SEASONS,
      CURRENT_SEASON,
      PREVIEW_SEASON,
      new Map(dungeons.map((d) => [d.file, d])),
    )
    expect(built.index).toEqual(readJson('dungeons.json'))
    expect(built.seasons).toEqual(readJson('seasons.json'))
  })

  it('leave no extracted dungeon outside every season', () => {
    expect(findOrphans(dungeons, SEASONS)).toEqual([])
  })

  it('record which MDT release every dungeon came out of', () => {
    for (const d of dungeons) expect(d.mdtVersion, d.slug).toMatch(/^\d+\.\d+/)
  })
})
