// ABOUTME: Tests the map image: the card or the full map, "Map coming" for a dungeon without a map, and once an image fails.
// ABOUTME: jsdom loads no image, so each failure is dispatched by hand with fireEvent.error.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import cards from 'virtual:map-cards'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList, mapUrl } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import MapImage from './MapImage'

afterEach(cleanup)

const [first, second] = dungeonList.filter((d) => d.slug in cards)
/** Loadable like a dungeon, but none: `build:maps` will never write a map for it. */
const WITHOUT_MAP = '__fixtures__'

describe('MapImage', () => {
  it('draws the dungeon’s full map, with the attributes it is given', () => {
    const { container } = renderEn(<MapImage slug={first.slug} size="full" comingClassName="coming" width={1920} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(mapUrl(first.slug))
    expect(img.getAttribute('width')).toBe('1920')
    expect(screen.queryByText('Map coming')).toBeNull()
  })

  it('draws the card-sized image at card size', () => {
    const { container } = renderEn(<MapImage slug={first.slug} size="card" comingClassName="coming" />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(cards[first.slug])
  })

  it('says the map is coming, and asks for no image, for a dungeon without a map', () => {
    const { container } = renderEn(<MapImage slug={WITHOUT_MAP} size="card" comingClassName="coming" />)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('Map coming').className).toBe('coming')
  })

  it('says the map is coming once the image fails to load, in the placeholder’s own classes', () => {
    const { container } = renderEn(<MapImage slug={first.slug} size="full" comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('Map coming').className).toBe('coming')
  })

  it('tries again when it is handed another dungeon', () => {
    const { container, rerender } = renderEn(<MapImage slug={first.slug} size="full" comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    rerender(<MapImage slug={second.slug} size="full" comingClassName="coming" />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(mapUrl(second.slug))
  })

  it('says it in French too', () => {
    renderFr(<MapImage slug={WITHOUT_MAP} size="card" comingClassName="coming" />)
    expect(screen.getByText('Carte à venir')).toBeDefined()
  })
})
