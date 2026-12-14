// ABOUTME: Tests a dungeon card on a real dungeon: its card-sized map, its "coming" states — no map yet, no mobs yet — and its load on hover.
// ABOUTME: The map's failure is dispatched by hand (jsdom loads no image); the empty dungeon is a real card with its mobs turned off.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { getHomeCard } from '../lib/codex'
import { DungeonNotLoadedError, dungeonList, dungeonName, getLookup } from '../lib/data'
import { mapSrc } from '../lib/maps'
import { FIRST_LOAD, renderEn, renderFr } from '../test/render'
import DungeonGrid, { DungeonCard } from './DungeonGrid'

afterEach(cleanup)

const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

const summary = dungeonList[0]
const real = getHomeCard(summary.slug, 'en')!
/**
 * A real card for a dungeon MDT lists before populating it. Kept even while a preview dungeon is
 * really empty: e2e/seasons.spec.ts skips its own scenario once MDT populates them all, and leaves
 * this sentence to this test.
 */
const empty = { ...real, hasMobs: false }

describe('A card’s map', () => {
  it('is the card-sized image, not the full map', () => {
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(mapSrc(summary.slug, 'card'))
  })
})

describe('A card whose map has not shipped', () => {
  it('says the map is coming once the image fails, and keeps the rest of the card', () => {
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    fireEvent.error(container.querySelector('img')!)
    const card = container.querySelector(`a[href="/d/${summary.slug}"]`) as HTMLElement
    expect(within(card).getByText('Map coming')).toBeDefined()
    expect(within(card).getByText(dungeonName(summary.slug, 'en'))).toBeDefined()
  })
})

describe('A card for a dungeon MDT lists no mob for yet', () => {
  it('says its data is coming in place of the counts', () => {
    renderEn(<DungeonCard summary={summary} card={empty} />, inRouter)
    expect(screen.getByText('Data coming')).toBeDefined()
    expect(screen.queryByText(`${summary.packCount} packs`)).toBeNull()
    expect(screen.queryByText(`${summary.totalCount} forces`)).toBeNull()
  })

  it('shows the counts for a dungeon with mobs', () => {
    renderEn(<DungeonCard summary={summary} card={real} />, inRouter)
    expect(screen.queryByText('Data coming')).toBeNull()
    expect(screen.getByText(`${summary.packCount} packs`)).toBeDefined()
  })

  it('says it in French too', () => {
    renderFr(<DungeonCard summary={summary} card={{ ...getHomeCard(summary.slug, 'fr')!, hasMobs: false }} />, inRouter)
    expect(screen.getByText('Données à venir')).toBeDefined()
  })
})

describe('Pointing at a card', () => {
  it('starts loading its dungeon before the reader clicks', async () => {
    // Nothing in this file loads a dungeon, so the load below can only come from the pointer.
    expect(() => getLookup(summary.slug)).toThrow(DungeonNotLoadedError)
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    fireEvent.pointerEnter(container.querySelector(`a[href="/d/${summary.slug}"]`)!)
    await waitFor(() => expect(getLookup(summary.slug)).toBeDefined(), FIRST_LOAD)
  })
})
