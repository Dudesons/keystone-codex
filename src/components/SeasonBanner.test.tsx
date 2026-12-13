// ABOUTME: Tests the strip a dungeon's pages wear outside the current season, and the way back to that season.
// ABOUTME: Preview and archive cases run on withSeasonAs(); a dungeon's own MDT version is told apart from the global one.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from '../lib/codex'
import { getDungeon, getLookup, mdtRelease, type DungeonLookup } from '../lib/data'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { renderEn, renderFr } from '../test/render'
import { withSeasonAs } from '../test/seasons'
import DungeonHeader from './DungeonHeader'
import SeasonBanner from './SeasonBanner'
import { SearchProvider } from './SearchPalette'

afterEach(cleanup)

// A dungeon of the current season, which wears no banner.
const currentSlug = currentSeason().dungeons[0]

// The season the real dungeons live in, given another status by withSeasonAs: today the current
// season, later a past one — so these tests keep a season that has dungeons.
const real = seasonList.find((s) => s.dungeons.length > 0)!
const slug = real.dungeons[0]

beforeAll(() => Promise.all([loadDungeon(currentSlug, 'en'), loadDungeon(slug, 'en')]))

// Every dungeon carries the release installed today, so a banner reading the global release
// instead of its own dungeon's would still pass. An archived dungeon froze at an older one; a
// preview dungeon came out of MDT's development branch.
const frozenVersion = '0.0.1-frozen'
const devVersion = '0.0.2-alpha'

const header = (headerSlug: string, seasons?: Season[], lookup: DungeonLookup = getLookup(headerSlug)!) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <DungeonHeader slug={headerSlug} lookup={lookup} view="overview" seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )

/** Where the header's way back leads: it is the one link reading "←". */
const backTo = () => screen.getByText('←').closest('a')!.getAttribute('href')

describe('SeasonBanner', () => {
  it('stays out of the way on a dungeon of the current season', () => {
    renderEn(<SeasonBanner slug={currentSlug} version={frozenVersion} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names an archived dungeon’s season and the MDT release it froze at, not the installed one', () => {
    expect(frozenVersion).not.toBe(mdtRelease.version)
    const seasons = withSeasonAs('archived', real)
    renderEn(<SeasonBanner slug={slug} version={frozenVersion} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — archived · MDT data ${frozenVersion}`,
    )
  })

  it('says a preview dungeon is not live yet, and runs on MDT’s development data', () => {
    expect(devVersion).not.toBe(mdtRelease.version)
    const seasons = withSeasonAs('preview', real)
    renderEn(<SeasonBanner slug={slug} version={devVersion} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — preview, not live yet · MDT dev data ${devVersion} · ` +
        `routes target MDT’s development version`,
    )
  })

  it('says an archive in French too', () => {
    const seasons = withSeasonAs('archived', real)
    renderFr(<SeasonBanner slug={slug} version={frozenVersion} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — archivée`)
  })

  it('says a preview in French too', () => {
    const seasons = withSeasonAs('preview', real)
    renderFr(<SeasonBanner slug={slug} version={devVersion} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — aperçu, pas encore en jeu`)
  })
})

describe('DungeonHeader', () => {
  it('wears no banner on a dungeon of the current season, and leads back to the home page', () => {
    header(currentSlug)
    expect(screen.queryByRole('note')).toBeNull()
    expect(backTo()).toBe('/')
  })

  it('wears the banner on every tab of an archived dungeon', () => {
    header(slug, withSeasonAs('archived', real))
    expect(screen.getByRole('note')).toBeDefined()
    expect(screen.getByRole('heading', { name: getDungeon(slug)!.englishName })).toBeDefined()
  })

  it('leads an archived dungeon back to its own season', () => {
    const seasons = withSeasonAs('archived', real)
    header(slug, seasons)
    expect(backTo()).toBe(`/?season=${seasons[1].id}`)
  })

  it('leads a preview dungeon back to the preview', () => {
    const seasons = withSeasonAs('preview', real)
    header(slug, seasons)
    expect(backTo()).toBe(`/?season=${seasons[1].id}`)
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
