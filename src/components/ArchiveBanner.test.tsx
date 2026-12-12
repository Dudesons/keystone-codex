// ABOUTME: Tests the strip an archived dungeon's pages wear, and that a current dungeon wears none.
// ABOUTME: Archive cases run on withCurrentArchived(): the dungeons and their MDT versions are real.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { getDungeon, getLookup } from '../lib/data'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { renderEn, renderFr } from '../test/render'
import { withCurrentArchived } from '../test/seasons'
import ArchiveBanner from './ArchiveBanner'
import DungeonHeader from './DungeonHeader'
import { SearchProvider } from './SearchPalette'

afterEach(cleanup)

// A dungeon of the current season, which wears no banner.
const currentSlug = currentSeason().dungeons[0]

// The season the real dungeons live in, archived by withCurrentArchived: today the current
// season, later a past one — so the archive tests keep a season that has dungeons.
const real = seasonList.find((s) => s.dungeons.length > 0)!
const slug = real.dungeons[0]

const header = (headerSlug: string, seasons?: Season[]) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <DungeonHeader slug={headerSlug} lookup={getLookup(headerSlug)!} view="overview" seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )

describe('ArchiveBanner', () => {
  it('stays out of the way on a dungeon of the current season', () => {
    renderEn(<ArchiveBanner slug={currentSlug} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names the season and the MDT release an archived dungeon froze at', () => {
    const seasons = withCurrentArchived(real)
    renderEn(<ArchiveBanner slug={slug} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — archived · MDT data ${getDungeon(slug)!.mdtVersion}`,
    )
  })

  it('says it in French too', () => {
    const seasons = withCurrentArchived(real)
    renderFr(<ArchiveBanner slug={slug} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — archivée`)
  })
})

describe('DungeonHeader', () => {
  it('wears no banner on a dungeon of the current season', () => {
    header(currentSlug)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('wears the banner on every tab of an archived dungeon', () => {
    header(slug, withCurrentArchived(real))
    expect(screen.getByRole('note')).toBeDefined()
    expect(screen.getByRole('heading', { name: getDungeon(slug)!.englishName })).toBeDefined()
  })
})
