// ABOUTME: Tests a dungeon card's "coming" states on a real dungeon: no map yet, and no mobs yet.
// ABOUTME: The map's failure is dispatched by hand (jsdom loads no image); the empty dungeon is a real one emptied.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import DungeonGrid, { DungeonCard } from './DungeonGrid'

afterEach(cleanup)

const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

const summary = dungeonList[0]
const real = getDungeon(summary.slug)!
/** What MDT's development branch carries for a dungeon it lists before populating it. */
const empty = { ...real, enemies: [] }

describe('A card whose map has not shipped', () => {
  it('says the map is coming once the image fails, and keeps the rest of the card', () => {
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    fireEvent.error(container.querySelector('img')!)
    const card = container.querySelector(`a[href="/d/${summary.slug}"]`) as HTMLElement
    expect(within(card).getByText('Map coming')).toBeDefined()
    expect(within(card).getByText(summary.englishName)).toBeDefined()
  })
})

describe('A card for a dungeon MDT lists no mob for yet', () => {
  it('says its data is coming in place of the counts', () => {
    renderEn(<DungeonCard summary={summary} dungeon={empty} />, inRouter)
    expect(screen.getByText('Data coming')).toBeDefined()
    expect(screen.queryByText(`${summary.packCount} packs`)).toBeNull()
    expect(screen.queryByText(`${summary.totalCount} forces`)).toBeNull()
  })

  it('shows the counts for a dungeon with mobs', () => {
    renderEn(<DungeonCard summary={summary} dungeon={real} />, inRouter)
    expect(screen.queryByText('Data coming')).toBeNull()
    expect(screen.getByText(`${summary.packCount} packs`)).toBeDefined()
  })

  it('says it in French too', () => {
    renderFr(<DungeonCard summary={summary} dungeon={empty} />, inRouter)
    expect(screen.getByText('Données à venir')).toBeDefined()
  })
})
