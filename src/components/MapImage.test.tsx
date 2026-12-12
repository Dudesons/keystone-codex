// ABOUTME: Tests the map image's fallback: the real map's address, then "Map coming" once the image fails.
// ABOUTME: jsdom loads no image, so each failure is dispatched by hand with fireEvent.error.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList, mapUrl } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import MapImage from './MapImage'

afterEach(cleanup)

const [first, second] = dungeonList

describe('MapImage', () => {
  it('draws the dungeon’s map, with the attributes it is given', () => {
    const { container } = renderEn(<MapImage slug={first.slug} comingClassName="coming" width={1920} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(mapUrl(first.slug))
    expect(img.getAttribute('width')).toBe('1920')
    expect(screen.queryByText('Map coming')).toBeNull()
  })

  it('says the map is coming once the image fails to load, in the placeholder’s own classes', () => {
    const { container } = renderEn(<MapImage slug={first.slug} comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('Map coming').className).toBe('coming')
  })

  it('tries again when it is handed another dungeon', () => {
    const { container, rerender } = renderEn(<MapImage slug={first.slug} comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    rerender(<MapImage slug={second.slug} comingClassName="coming" />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(mapUrl(second.slug))
  })

  it('says it in French too', () => {
    const { container } = renderFr(<MapImage slug={first.slug} comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    expect(screen.getByText('Carte à venir')).toBeDefined()
  })
})
