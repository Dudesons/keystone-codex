// @vitest-environment jsdom
// ABOUTME: The search palette: what it lists, and where a chosen row goes.
// ABOUTME: Mounted inside a real router, so a navigation is a real navigation.

import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { HitWhere, SearchProvider, useSearch } from './SearchPalette'
import DungeonHeader from './DungeonHeader'
import { dungeonList, dungeonName, getLookup, getNpcLabel } from '../lib/data'
import { search } from '../lib/search'
import { currentSeason } from '../lib/seasons'
import { loadDungeon, loadSearchIndex } from '../lib/codex'
import { FIRST_LOAD, renderEn, renderFr } from '../test/render'
import { withSeasonAs } from '../test/seasons'

afterEach(cleanup)

// Awaited here rather than in a beforeAll: `Where a hit lives` reads this dungeon while the file is
// collected. The dungeon only: the index is loaded by the describes that need it ready, so the first
// test meets it cold.
await loadDungeon(currentSeason().dungeons[0], 'en')

/**
 * `fireEvent` rather than `user-event`: this repository does not carry that package, and every
 * other component test here drives the DOM the same way. A keyboard command therefore has to be
 * dispatched at the element that handles it, which is the input.
 */

/** Shows the current address, so a navigation is observable without a real browser. */
function Address() {
  return <span data-testid="address">{useLocation().pathname}</span>
}

function OpenButton() {
  const { open } = useSearch()
  return <button onClick={open}>open it</button>
}

const mount = () =>
  renderEn(
    <MemoryRouter initialEntries={['/']}>
      <SearchProvider>
        <OpenButton />
        <Address />
      </SearchProvider>
    </MemoryRouter>,
  )

const openPalette = () => {
  fireEvent.click(screen.getByRole('button', { name: 'open it' }))
  // Typed as the input it is: `getByRole` returns `HTMLElement`, which carries no `value`.
  return screen.getByRole('combobox') as HTMLInputElement
}

const type = (value: string) => {
  const box = screen.getByRole('combobox')
  fireEvent.change(box, { target: { value } })
  return box
}

const firstMob = () => {
  const slug = dungeonList[0].slug
  const enemy = [...getLookup(slug)!.enemyById.values()][0]
  return { slug, npcId: enemy.id, name: getNpcLabel(enemy, 'en').name }
}

describe('Loading the index', () => {
  // The dungeon the mob searched for comes from, and not the index, which these tests meet loading.
  beforeAll(() => loadDungeon(dungeonList[0].slug, 'en'))

  it('the field takes a query at once, and the results follow the index', async () => {
    const { name, npcId } = firstMob()
    mount()
    openPalette()
    type(name)
    expect(screen.getByRole('status').textContent).toBe('Loading…')
    expect(await screen.findByTestId(`hit-${npcId}`, undefined, FIRST_LOAD)).toBeDefined()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('keeps the first result selected when an arrow key is pressed while loading', async () => {
    // French, because the test above has already loaded the English index.
    const { slug, npcId } = firstMob()
    renderFr(
      <MemoryRouter initialEntries={['/']}>
        <SearchProvider>
          <OpenButton />
          <Address />
        </SearchProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'open it' }))
    const box = type(String(npcId))
    expect(screen.getByRole('status')).toBeDefined()
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    await screen.findByTestId(`hit-${npcId}`, undefined, FIRST_LOAD)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('address').textContent).toBe(`/d/${slug}/codex/mob/${npcId}`)
  })
})

describe('Opening and closing', () => {
  beforeAll(() => loadSearchIndex('en'))

  it('shows no palette until something opens it', () => {
    mount()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('opens when a consumer calls open()', () => {
    mount()
    expect(openPalette()).toBeDefined()
  })

  it('closes on Escape', () => {
    mount()
    const box = openPalette()
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('closes when the backdrop is clicked', () => {
    const { container } = mount()
    openPalette()
    fireEvent.click(container.querySelector('[data-search-backdrop]')!)
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('forgets the previous query when reopened', () => {
    mount()
    openPalette()
    type('abc')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' })
    expect(openPalette().value).toBe('')
  })
})

describe('Listing results', () => {
  beforeAll(() => Promise.all([loadSearchIndex('en'), loadDungeon(dungeonList[0].slug, 'en')]))

  it('lists a mob searched by name, with its dungeon', () => {
    const { name, npcId } = firstMob()
    mount()
    openPalette()
    type(name)
    const row = screen.getByTestId(`hit-${npcId}`)
    expect(within(row).getByText(name)).toBeDefined()
    expect(within(row).getByText(dungeonName(dungeonList[0].slug, 'en'))).toBeDefined()
  })

  it('says which spell put a mob in the list', () => {
    const slug = dungeonList[0].slug
    const enemy = [...getLookup(slug)!.enemyById.values()].find((e) => e.spells.length > 0)!
    mount()
    openPalette()
    type(String(enemy.spells[0].id))
    expect(within(screen.getByTestId(`hit-${enemy.id}`)).getByText(/casts /)).toBeDefined()
  })

  it('says so when nothing matches, rather than showing an empty box', () => {
    mount()
    openPalette()
    type('zzzzqqqqxxxx')
    expect(screen.getByText(/Nothing matches/)).toBeDefined()
  })

  it('reports the true total when the cap bites', () => {
    mount()
    openPalette()
    type('a')
    expect(screen.getByText(/Showing \d+ of \d+/)).toBeDefined()
  })

  it('shows no count when everything found is on screen', () => {
    const { npcId } = firstMob()
    mount()
    openPalette()
    type(String(npcId))
    expect(screen.queryByText(/Showing/)).toBeNull()
  })
})

describe('Choosing a result', () => {
  beforeAll(() => Promise.all([loadSearchIndex('en'), loadDungeon(dungeonList[0].slug, 'en')]))

  it('goes to the mob’s card on click', () => {
    const { slug, npcId, name } = firstMob()
    mount()
    openPalette()
    type(name)
    fireEvent.click(screen.getByTestId(`hit-${npcId}`))
    expect(screen.getByTestId('address').textContent).toBe(`/d/${slug}/codex/mob/${npcId}`)
  })

  it('goes to the first result on Enter', () => {
    const { name } = firstMob()
    mount()
    const box = openPalette()
    type(name)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('address').textContent).toMatch(/\/codex\/mob\//)
  })

  it('moves the selection with the arrow keys before Enter takes it', () => {
    mount()
    const box = openPalette()
    type('a')
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    const rows = screen.getAllByTestId(/^hit-/)
    expect(rows[1].getAttribute('aria-selected')).toBe('true')
    expect(rows[0].getAttribute('aria-selected')).toBe('false')
  })

  it('does not walk the selection off either end of the list', () => {
    mount()
    const box = openPalette()
    type('a')
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(screen.getAllByTestId(/^hit-/)[0].getAttribute('aria-selected')).toBe('true')
  })

  it('starts again from the top when the query changes', () => {
    // A new query is a new list, and Enter takes whatever is selected — so a stale index would
    // open a mob the reader never saw.
    mount()
    const box = openPalette()
    type('a')
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    type('ab')
    expect(screen.getAllByTestId(/^hit-/)[0].getAttribute('aria-selected')).toBe('true')
  })

  it('closes once a result has been taken', () => {
    const { npcId, name } = firstMob()
    mount()
    openPalette()
    type(name)
    fireEvent.click(screen.getByTestId(`hit-${npcId}`))
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('does nothing on Enter when nothing matched', () => {
    mount()
    const box = openPalette()
    type('zzzzqqqqxxxx')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('address').textContent).toBe('/')
    expect(screen.getByRole('combobox')).toBeDefined()
  })
})

describe('The trigger button', () => {
  beforeAll(() => Promise.all([loadSearchIndex('en'), loadDungeon(dungeonList[0].slug, 'en')]))

  it('opens the palette from a dungeon header', () => {
    // A shortcut nobody knows about is a feature nobody has, so the header carries a control.
    const slug = dungeonList[0].slug
    renderEn(
      <MemoryRouter initialEntries={[`/d/${slug}`]}>
        <SearchProvider>
          <DungeonHeader slug={slug} lookup={getLookup(slug)!} view="overview" />
        </SearchProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(screen.getByRole('combobox')).toBeDefined()
  })
})

describe('Where a hit lives', () => {
  beforeAll(() => loadSearchIndex('en'))

  const slug = currentSeason().dungeons[0]
  const id = String([...getLookup(slug)!.enemyById.values()][0].id)

  it('names the season of a hit in an archived dungeon', () => {
    const seasons = withSeasonAs('archived')
    const hit = search(id, 'en', undefined, seasons).hits[0]
    renderEn(<HitWhere hit={hit} />)
    expect(screen.getByText(`${seasons[1].expansion} S${seasons[1].number}`)).toBeDefined()
  })

  it('names the season of a hit in a preview dungeon, as a preview', () => {
    const seasons = withSeasonAs('preview')
    const hit = search(id, 'en', undefined, seasons).hits[0]
    renderEn(<HitWhere hit={hit} />)
    expect(screen.getByText(`${seasons[1].expansion} S${seasons[1].number} · preview`)).toBeDefined()
  })

  it('names only the dungeon of a hit in the current season', () => {
    const hit = search(id, 'en').hits[0]
    const { container } = renderEn(<HitWhere hit={hit} />)
    expect(container.textContent).toBe(hit.dungeonName)
  })
})
