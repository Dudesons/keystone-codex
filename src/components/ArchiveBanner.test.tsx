// ABOUTME: Tests the strip an archived dungeon's pages wear, and that a current dungeon wears none.
// ABOUTME: Archive cases run on withCurrentArchived(): the dungeons and their MDT versions are real.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { getDungeon, getLookup } from '../lib/data'
import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'
import { renderEn, renderFr } from '../test/render'
import { withCurrentArchived } from '../test/seasons'
import ArchiveBanner from './ArchiveBanner'
import DungeonHeader from './DungeonHeader'
import { SearchProvider } from './SearchPalette'

afterEach(cleanup)

const slug = currentSeason().dungeons[0]

const header = (seasons?: Season[]) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <DungeonHeader slug={slug} lookup={getLookup(slug)!} view="overview" seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )

describe('ArchiveBanner', () => {
  it('stays out of the way on a dungeon of the current season', () => {
    renderEn(<ArchiveBanner slug={slug} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names the season and the MDT release an archived dungeon froze at', () => {
    const seasons = withCurrentArchived()
    renderEn(<ArchiveBanner slug={slug} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — archived · MDT data ${getDungeon(slug)!.mdtVersion}`,
    )
  })

  it('says it in French too', () => {
    const seasons = withCurrentArchived()
    renderFr(<ArchiveBanner slug={slug} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — archivée`)
  })
})

describe('DungeonHeader', () => {
  it('wears no banner on a dungeon of the current season', () => {
    header()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('wears the banner on every tab of an archived dungeon', () => {
    header(withCurrentArchived())
    expect(screen.getByRole('note')).toBeDefined()
    expect(screen.getByRole('heading', { name: getDungeon(slug)!.englishName })).toBeDefined()
  })
})
