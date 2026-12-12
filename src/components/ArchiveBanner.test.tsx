// ABOUTME: Tests the strip an archived dungeon's pages wear, and that a current dungeon wears none.
// ABOUTME: Archive cases run on withSeasonAs('archived'); a dungeon's own MDT version is told apart from the global one.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { getDungeon, getLookup, mdtRelease, type DungeonLookup } from '../lib/data'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { renderEn, renderFr } from '../test/render'
import { withSeasonAs } from '../test/seasons'
import ArchiveBanner from './ArchiveBanner'
import DungeonHeader from './DungeonHeader'
import { SearchProvider } from './SearchPalette'

afterEach(cleanup)

// A dungeon of the current season, which wears no banner.
const currentSlug = currentSeason().dungeons[0]

// The season the real dungeons live in, archived by withSeasonAs: today the current
// season, later a past one — so the archive tests keep a season that has dungeons.
const real = seasonList.find((s) => s.dungeons.length > 0)!
const slug = real.dungeons[0]

// Every dungeon carries the release installed today, so a banner reading the global release
// instead of its own dungeon's would still pass. An archived dungeon froze at an older one.
const frozenVersion = '0.0.1-frozen'

const header = (headerSlug: string, seasons?: Season[], lookup: DungeonLookup = getLookup(headerSlug)!) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <DungeonHeader slug={headerSlug} lookup={lookup} view="overview" seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )

describe('ArchiveBanner', () => {
  it('stays out of the way on a dungeon of the current season', () => {
    renderEn(<ArchiveBanner slug={currentSlug} version={frozenVersion} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names the season and the MDT release the dungeon froze at, not the installed one', () => {
    expect(frozenVersion).not.toBe(mdtRelease.version)
    const seasons = withSeasonAs('archived', real)
    renderEn(<ArchiveBanner slug={slug} version={frozenVersion} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — archived · MDT data ${frozenVersion}`,
    )
  })

  it('says it in French too', () => {
    const seasons = withSeasonAs('archived', real)
    renderFr(<ArchiveBanner slug={slug} version={frozenVersion} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — archivée`)
  })
})

describe('DungeonHeader', () => {
  it('wears no banner on a dungeon of the current season', () => {
    header(currentSlug)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('wears the banner on every tab of an archived dungeon', () => {
    header(slug, withSeasonAs('archived', real))
    expect(screen.getByRole('note')).toBeDefined()
    expect(screen.getByRole('heading', { name: getDungeon(slug)!.englishName })).toBeDefined()
  })

  it('reads the release from the dungeon it was handed', () => {
    // Same dungeon, same everything, one field overridden — the doctored-lookup pattern of
    // DungeonMap.test.tsx, since no committed dungeon froze at a release other than today's.
    const lookupOf = getLookup(slug)!
    const doctored: DungeonLookup = { ...lookupOf, dungeon: { ...lookupOf.dungeon, mdtVersion: frozenVersion } }
    header(slug, withSeasonAs('archived', real), doctored)
    const note = screen.getByRole('note').textContent
    expect(note).toContain(frozenVersion)
    expect(note).not.toContain(mdtRelease.version)
  })
})
