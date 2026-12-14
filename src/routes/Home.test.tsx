// ABOUTME: Tests the home page against the real season pool.
// ABOUTME: Covers the dungeon cards, the codex progress bar, the season picker and the language switcher.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { contentProgress, getDungeonContent } from '../lib/content'
import { dungeonList, dungeonName, getDungeon } from '../lib/data'
import { getHighlights } from '../lib/highlights'
import { loadEverything } from '../test/load'
import { renderEn, renderFr } from '../test/render'
import Home from './Home'
import { SearchProvider } from '../components/SearchPalette'
import { mdtRelease } from '../lib/data'
import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'
import { withSeasonAs } from '../test/seasons'

afterEach(cleanup)

// The page itself reads no dungeon: these tests load them all to compare its cards with the stores.
beforeAll(loadEverything)

/** Shows the current search string, so a pick is observable without a real browser. */
function Address() {
  return <span data-testid="address">{useLocation().search}</span>
}

/**
 * `Home` calls `useSearch`, which throws outside a provider — so every test in this file reads
 * through a mount that supplies one. Written as nested elements rather than the `wrapper` option
 * because two wrappers do not fit it; `renderIn` nests a caller's wrapper inside the locale
 * provider, so this is equivalent.
 */
const mountAt = (path: string, seasons?: Season[]) =>
  renderEn(
    <MemoryRouter initialEntries={[path]}>
      <SearchProvider>
        <Home seasons={seasons} />
        <Address />
      </SearchProvider>
    </MemoryRouter>,
  )

const mount = (seasons?: Season[]) => mountAt('/', seasons)

/**
 * The rows of the season the page shows without a parameter. `dungeons.json` also carries every
 * other season's dungeons, which the page leaves to the picker.
 */
const shown = dungeonList.filter((d) => currentSeason().dungeons.includes(d.slug))

const picker = () => screen.getByRole('combobox', { name: 'Season' }) as HTMLSelectElement

describe('Dungeon list', () => {
  it('shows one card per dungeon of the current season', () => {
    const { container } = mount()
    const grid = container.querySelector(`section[data-season="${currentSeason().id}"]`) as HTMLElement
    expect(grid.querySelectorAll('a[href^="/d/"]')).toHaveLength(currentSeason().dungeons.length)
  })

  it('links to every dungeon page', () => {
    const { container } = mount()
    for (const d of shown) {
      expect(container.querySelector(`a[href="/d/${d.slug}"]`), d.slug).not.toBeNull()
    }
  })

  it('names every dungeon', () => {
    mount()
    for (const d of shown) {
      expect(screen.getByText(dungeonName(d.slug, 'en'))).toBeDefined()
    }
  })

  it('names every dungeon in French for a French reader', () => {
    renderFr(
      <MemoryRouter>
        <SearchProvider>
          <Home />
        </SearchProvider>
      </MemoryRouter>,
    )
    for (const d of shown) {
      expect(screen.getByRole('heading', { level: 2, name: dungeonName(d.slug, 'fr') }), d.slug).toBeDefined()
    }
    expect(screen.getByRole('heading', { level: 2, name: 'Antre de Nalorakk' })).toBeDefined()
  })

  it('summarizes bosses, packs and forces', () => {
    const { container } = mount()
    const first = shown[0]
    const card = container.querySelector(`a[href="/d/${first.slug}"]`) as HTMLElement
    const text = within(card)
    const bosses = getHighlights(first.slug).bosses.length
    expect(text.getByText(`${bosses} ${bosses === 1 ? 'boss' : 'bosses'}`)).toBeDefined()
    expect(text.getByText(`${first.packCount} packs`)).toBeDefined()
    expect(text.getByText(`${first.totalCount} forces`)).toBeDefined()
  })

  /**
   * Counted where `rank` is resolved, not from the `bosses` field the extraction writes out of
   * MDT's `isBoss`. Asserted for every dungeon rather than the first, because the first one in
   * the pool is a dungeon where the two happen to agree — which is why the assertion above
   * could never have caught this on its own.
   */
  it('counts a demoted mob as no boss, on every dungeon in the pool', () => {
    const { container } = mount()
    for (const d of shown) {
      const card = container.querySelector(`a[href="/d/${d.slug}"]`) as HTMLElement
      const n = getHighlights(d.slug).bosses.length
      expect(within(card).getByText(`${n} ${n === 1 ? 'boss' : 'bosses'}`), d.slug).toBeDefined()
    }
  })

  /**
   * The concrete regression, named so it cannot be silently generalised away. MDT 6.2.8 flags
   * eight bosses in Ruby Life Pools; four of them carry `rank: miniboss`, and its own briefing
   * lists four. The home card used to be the one page that said eight.
   */
  it('says four bosses for Ruby Life Pools, where MDT flags eight', () => {
    expect(dungeonList.find((d) => d.slug === 'ruby-life-pools')!.bosses).toBe(8)
    expect(getHighlights('ruby-life-pools').bosses).toHaveLength(4)

    const { container } = mount()
    const card = container.querySelector('a[href="/d/ruby-life-pools"]') as HTMLElement
    expect(within(card).getByText('4 bosses')).toBeDefined()
    expect(within(card).queryByText('8 bosses')).toBeNull()
  })
})

describe('Codex progress', () => {
  it('counts written entries against the number of distinct mobs', () => {
    const { container } = mount()
    const first = shown[0]
    const dungeon = getDungeon(first.slug)!
    const expected = contentProgress(first.slug, [...new Set(dungeon.enemies.map((e) => e.id))])
    const card = container.querySelector(`a[href="/d/${first.slug}"]`) as HTMLElement
    expect(within(card).getByText(`${expected.written}/${expected.total} cards`)).toBeDefined()
  })

  it('reflects the progress in the bar width', () => {
    const { container } = mount()
    const first = shown[0]
    const dungeon = getDungeon(first.slug)!
    const { written, total } = contentProgress(
      first.slug,
      [...new Set(dungeon.enemies.map((e) => e.id))],
    )
    const card = container.querySelector(`a[href="/d/${first.slug}"]`) as HTMLElement
    const bar = card.querySelector<HTMLElement>('.bg-gold-500')!
    expect(bar.style.width).toBe(`${total ? (written / total) * 100 : 0}%`)
  })
})

describe('Dungeon metadata', () => {
  it('shows timer and summary only once they are filled in', () => {
    const { container } = mount()
    for (const d of shown) {
      const content = getDungeonContent(d.slug)
      const card = container.querySelector(`a[href="/d/${d.slug}"]`) as HTMLElement
      if (!content?.timer) {
        expect(within(card).queryByText(/ min$/), d.slug).toBeNull()
      }
      if (content?.summary) {
        expect(within(card).getByText(content.summary), d.slug).toBeDefined()
      }
    }
  })
})

describe('Page landmarks', () => {
  it('announces which season it covers', () => {
    mount()
    expect(screen.getByRole('option', { name: 'Midnight · Season 2', selected: true })).toBeDefined()
    expect(screen.getByText('Mythic+ Codex')).toBeDefined()
  })

  it('offers the language switcher and flips the whole chrome', () => {
    mount()
    const enButton = screen.getByRole('button', { name: 'EN' })
    expect(enButton.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'FR' }))
    expect(screen.getByRole('option', { name: 'Midnight · Saison 2', selected: true })).toBeDefined()
    expect(screen.getByText('Codex Mythique+')).toBeDefined()
  })

  it('points at `content/` for writing', () => {
    const { container } = mount()
    expect(container.textContent).toContain('content/')
  })
})

describe('Credits', () => {
  it('credits MDT and Wowhead, and says the project is not Blizzard’s', () => {
    mount()
    expect(screen.getByRole('link', { name: 'Mythic Dungeon Tools' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Wowhead' })).toBeDefined()
    expect(screen.getByText(/neither affiliated with nor endorsed by/i)).toBeDefined()
  })

  it('names the MDT release the map and the forces came out of', () => {
    const { container } = mount()
    expect(container.textContent).toContain(mdtRelease.version)
  })
})

describe('Search', () => {
  it('offers a way in, since a shortcut nobody knows is a feature nobody has', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(screen.getByRole('combobox', { name: 'Search mobs and spells' })).toBeDefined()
  })
})

describe('Seasons', () => {
  it('keeps the eyebrow as text while there is only one season', () => {
    mount([currentSeason()])
    expect(screen.queryByRole('combobox', { name: 'Season' })).toBeNull()
    expect(screen.getByText(`${currentSeason().expansion.toUpperCase()} · SEASON ${currentSeason().number}`)).toBeDefined()
  })

  it('offers every season in a menu once there is more than one, grouped by expansion', () => {
    const seasons = withSeasonAs('archived')
    mount(seasons)
    const group = picker().querySelector(`optgroup[label="${seasons[0].expansion}"]`)!
    expect([...group.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      `${seasons[0].expansion} · Season ${seasons[0].number}`,
      `${seasons[1].expansion} · Season ${seasons[1].number} — archived`,
    ])
    expect(picker().value).toBe(seasons[0].id)
  })

  it('names a preview as one, in both languages', () => {
    const seasons = withSeasonAs('preview')
    mount(seasons)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('option', { name: `${expansion} · Season ${number} — preview` })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'FR' }))
    expect(screen.getByRole('option', { name: `${expansion} · Saison ${number} — aperçu` })).toBeDefined()
  })

  it('writes the pick into the address, and clears it for the current season', () => {
    const seasons = withSeasonAs('archived')
    mount(seasons)
    fireEvent.change(picker(), { target: { value: seasons[1].id } })
    expect(screen.getByTestId('address').textContent).toBe(`?season=${seasons[1].id}`)
    fireEvent.change(picker(), { target: { value: seasons[0].id } })
    expect(screen.getByTestId('address').textContent).toBe('')
  })

  it('shows the picked season alone: its cards, its count, and that it is archived', () => {
    const seasons = withSeasonAs('archived')
    const archived = seasons[1]
    const { container } = mountAt(`/?season=${archived.id}`, seasons)
    const grid = container.querySelector(`section[data-season="${archived.id}"]`) as HTMLElement
    expect(grid.querySelectorAll('a[href^="/d/"]')).toHaveLength(archived.dungeons.length)
    expect(container.querySelector(`section[data-season="${seasons[0].id}"]`)).toBeNull()
    expect(container.textContent).toContain(`The ${archived.dungeons.length} dungeons of the pool`)
    expect(screen.getByRole('note').textContent).toBe(`${archived.expansion} · Season ${archived.number} — archived`)
    expect(picker().value).toBe(archived.id)
  })

  it('says a picked preview is not live yet', () => {
    const seasons = withSeasonAs('preview')
    const { expansion, number } = seasons[1]
    mountAt(`/?season=${seasons[1].id}`, seasons)
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — preview, not live yet · mobs, positions and routes may change before release`,
    )
  })

  it('says nothing of the kind about the current season', () => {
    mount(withSeasonAs('archived'))
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('falls back to the current season on an id that names none', () => {
    const seasons = withSeasonAs('archived')
    const { container } = mountAt('/?season=no-such-season', seasons)
    expect(container.querySelector(`section[data-season="${seasons[0].id}"]`)).not.toBeNull()
    expect(picker().value).toBe(seasons[0].id)
  })

  it('keeps the picked season on the way to the tips', () => {
    const seasons = withSeasonAs('archived')
    const { container } = mountAt(`/?season=${seasons[1].id}`, seasons)
    expect(container.querySelector(`a[href="/tips?season=${seasons[1].id}"]`)).not.toBeNull()
  })

  it('links the tips plainly from the current season', () => {
    const { container } = mount()
    expect(container.querySelector('a[href="/tips"]')).not.toBeNull()
  })
})
