// ABOUTME: Tests the season-wide tips grouping against the real dungeon pool, in both languages.
// ABOUTME: Asserts lower bounds, so writing another card raises the page without failing the suite.

import { describe, expect, it } from 'vitest'
import { getSeasonTips, getTipsBySeason } from './tipIndex'
import { dungeonList } from './data'
import { getHighlights } from './highlights'
import { seasonList } from './seasons'
import { withSeasonAs } from '../test/seasons'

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
      const summary = dungeonList.find((d) => d.slug === group.slug)
      expect(group.name).toBe(summary?.englishName)
    }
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

describe('getTipsBySeason', () => {
  it('leads with the current season, holding what getSeasonTips holds', () => {
    const [first] = getTipsBySeason('en')
    expect(first.season.status).toBe('current')
    expect(first.groups).toEqual(getSeasonTips('en'))
  })

  it('keeps the current season even before anyone has written for it', () => {
    const [current, archived] = getTipsBySeason('en', withSeasonAs('archived', tipped))
    expect(current.season.status).toBe('current')
    expect(current.groups).toEqual([])
    expect(archived.groups).toEqual(getSeasonTips('en', tipped))
  })

  it('leaves out an archived season nobody wrote a tip for', () => {
    const untipped = dungeonList.find((d) => getHighlights(d.slug, 'en').tips.length === 0)!
    const [next, archived] = withSeasonAs('archived')
    const seasons = [next, { ...archived, dungeons: [untipped.slug] }]
    expect(getTipsBySeason('en', seasons).map((s) => s.season.id)).toEqual([next.id])
  })
})
