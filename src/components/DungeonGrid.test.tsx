// ABOUTME: Tests a dungeon card's "coming" states on a real dungeon.
// ABOUTME: The map's failure is dispatched by hand: jsdom loads no image.

// @vitest-environment jsdom
import { cleanup, fireEvent, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList } from '../lib/data'
import { renderEn } from '../test/render'
import DungeonGrid from './DungeonGrid'

afterEach(cleanup)

const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

const summary = dungeonList[0]

describe('A card whose map has not shipped', () => {
  it('says the map is coming once the image fails, and keeps the rest of the card', () => {
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    fireEvent.error(container.querySelector('img')!)
    const card = container.querySelector(`a[href="/d/${summary.slug}"]`) as HTMLElement
    expect(within(card).getByText('Map coming')).toBeDefined()
    expect(within(card).getByText(summary.englishName)).toBeDefined()
  })
})
