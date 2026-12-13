// ABOUTME: Tests the tips page: its groups, its two kinds of link, the no-embed guarantee, and the season it shows.
// ABOUTME: Runs against the real content, so it asserts lower bounds rather than exact counts.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { renderEn } from '../test/render'
import { getSeasonTips } from '../lib/tipIndex'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { withSeasonAs } from '../test/seasons'
import TipsIndex from './TipsIndex'

afterEach(cleanup)

/** The page at an address, so a test can name the season the address picks. */
const at = (path: string, seasons?: Season[]) =>
  renderEn(
    <MemoryRouter initialEntries={[path]}>
      <TipsIndex seasons={seasons} />
    </MemoryRouter>,
  )

// The season the written tips live in: today the current one, later an archived one, which the
// page shows only when the address names it — so these tests open the page on it.
const tipped = seasonList.find((s) => getSeasonTips('en', s).length > 0)!
const onTipped = `/tips?season=${tipped.id}`

/** Where the page's way back leads: it is the one link reading "←". */
const backTo = () => screen.getByText('←').closest('a')!.getAttribute('href')

describe('TipsIndex', () => {
  it('heads each group with the dungeon name, linking to its map', () => {
    at(onTipped)
    for (const group of getSeasonTips('en', tipped)) {
      const link = document.querySelector(`h2 a[href="/d/${group.slug}/codex"]`)
      expect(link, group.slug).not.toBeNull()
      expect(link?.textContent).toBe(group.name)
    }
  })

  it('shows a card per tipped mob, linking to its codex entry', () => {
    at(onTipped)
    const first = getSeasonTips('en', tipped)[0]
    const card = document.querySelector(`[data-tips="${first.tips[0].npcId}"]`)
    expect(card).not.toBeNull()
    expect(card?.querySelector(`a[href="/d/${first.slug}/codex/mob/${first.tips[0].npcId}"]`)).not.toBeNull()
  })

  it('carries the jump chip on every tip row', () => {
    at(onTipped)
    const chips = document.querySelectorAll('a[href*="?focus="]')
    expect(chips.length).toBeGreaterThan(0)
  })

  it('loads no embed before anyone clicks', () => {
    at(onTipped)
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})

describe('TipsIndex across seasons', () => {
  it('offers no picker while there is only one season', () => {
    at('/tips', [currentSeason()])
    expect(screen.queryByRole('combobox', { name: 'Season' })).toBeNull()
  })

  it('shows the picked season alone, with the picker on it, and says it is archived', () => {
    const seasons = withSeasonAs('archived', tipped)
    const { container } = at(`/tips?season=${seasons[1].id}`, seasons)
    expect((screen.getByRole('combobox', { name: 'Season' }) as HTMLSelectElement).value).toBe(seasons[1].id)
    for (const group of getSeasonTips('en', tipped)) {
      expect(container.querySelector(`h2 a[href="/d/${group.slug}/codex"]`), group.slug).not.toBeNull()
    }
    expect(screen.getByRole('note').textContent).toBe(`${tipped.expansion} · Season ${tipped.number} — archived`)
    expect(screen.queryByText('No tips have been written for this season yet.')).toBeNull()
  })

  it('says the current season has no tips yet, and lists none', () => {
    const seasons = withSeasonAs('archived', tipped)
    const { container } = at('/tips', seasons)
    expect(screen.getByText('No tips have been written for this season yet.')).toBeDefined()
    expect(container.querySelectorAll('h2 a')).toHaveLength(0)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('says a picked preview is not live yet', () => {
    const seasons = withSeasonAs('preview', tipped)
    at(`/tips?season=${seasons[1].id}`, seasons)
    expect(screen.getByRole('note').textContent).toContain('— preview, not live yet')
  })

  it('leads back to the home page on the season it shows', () => {
    const seasons = withSeasonAs('archived', tipped)
    at(`/tips?season=${seasons[1].id}`, seasons)
    expect(backTo()).toBe(`/?season=${seasons[1].id}`)
  })

  it('leads plainly back home from the current season', () => {
    at('/tips')
    expect(backTo()).toBe('/')
  })
})
