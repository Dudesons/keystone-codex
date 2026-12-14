// ABOUTME: Tests the season-wide tips grouping against the real dungeon pool, in both languages.
// ABOUTME: Asserts lower bounds, so writing another card raises the page without failing the suite.

import { describe, expect, it } from 'vitest'
import { getSeasonTips } from './tipIndex'
import { dungeonName } from './data'
import { getHighlights } from './highlights'
import { seasonList } from './seasons'
import { loadEverything } from '../test/load'

// Awaited here rather than in a beforeAll: finding the season below reads every season's
// dungeons while the file is collected.
await loadEverything()

// The season the written tips live in: today the current one, later an archived one.
const tipped = seasonList.find((s) => getSeasonTips('en', s).length > 0)!

describe('getSeasonTips', () => {
  it('lists only dungeons that have tips', () => {
    const groups = getSeasonTips('en', tipped)
    expect(groups.length).toBeGreaterThan(0)
    for (const group of groups) expect(group.tips.length).toBeGreaterThan(0)
  })

  it('holds the one tipped mob the codex has written', () => {
    const vale = getSeasonTips('en', tipped).find((g) => g.slug === 'the-blinding-vale')
    expect(vale?.tips.map((t) => t.npcId)).toContain(254850)
  })

  it('names each dungeon as the rest of the app does', () => {
    for (const group of getSeasonTips('en', tipped)) {
      expect(group.name).toBe(dungeonName(group.slug, 'en'))
    }
  })

  it('names each dungeon in the reader’s language', () => {
    const groups = getSeasonTips('fr', tipped)
    for (const group of groups) expect(group.name).toBe(dungeonName(group.slug, 'fr'))
    // Otherwise this would pass on English names.
    expect(groups.some((group) => group.name !== dungeonName(group.slug, 'en'))).toBe(true)
  })

  it('keeps the order getHighlights already chose', () => {
    for (const group of getSeasonTips('en', tipped)) {
      expect(group.tips).toEqual(getHighlights(group.slug, 'en').tips)
    }
  })

  it('works in French, with the same dungeons', () => {
    expect(getSeasonTips('fr', tipped).map((g) => g.slug)).toEqual(
      getSeasonTips('en', tipped).map((g) => g.slug),
    )
  })
})
