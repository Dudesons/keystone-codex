// ABOUTME: Tests the marker palette: which marker the next tap sets, None, and Clear all.
// ABOUTME: Stateless — the page owns the chosen marker, and this only says which one is showing.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { RaidMarker } from '../../lib/mdt/markers'
import { renderEn, renderFr } from '../../test/render'
import MarkerPalette from './MarkerPalette'

afterEach(cleanup)

const NAMES = ['Star', 'Circle', 'Diamond', 'Triangle', 'Moon', 'Square', 'Cross', 'Skull']

const mount = (over: Partial<React.ComponentProps<typeof MarkerPalette>> = {}) =>
  renderEn(<MarkerPalette marker={8} onMarker={() => {}} canClear={false} onClear={() => {}} {...over} />)

describe('MarkerPalette', () => {
  it('offers the eight markers by name, None and Clear all', () => {
    mount()
    for (const name of [...NAMES, 'None', 'Clear all markers']) {
      expect(screen.getByRole('button', { name })).toBeDefined()
    }
  })

  it('says which marker is chosen', () => {
    mount({ marker: 1 })
    expect(screen.getByRole('button', { name: 'Star' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Skull' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'None' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('says None is chosen when no marker is', () => {
    mount({ marker: null })
    expect(screen.getByRole('button', { name: 'None' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('reports the marker picked, and null for None', () => {
    const picked: (RaidMarker | null)[] = []
    mount({ onMarker: (m) => picked.push(m) })
    fireEvent.click(screen.getByRole('button', { name: 'Moon' }))
    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    expect(picked).toEqual([5, null])
  })

  it('disables Clear all while there is nothing to clear', () => {
    mount({ canClear: false })
    expect(screen.getByRole('button', { name: 'Clear all markers' }).hasAttribute('disabled')).toBe(true)
  })

  it('clears when there is something to clear', () => {
    let cleared = 0
    mount({ canClear: true, onClear: () => (cleared += 1) })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all markers' }))
    expect(cleared).toBe(1)
  })

  it('says a marker is only a planning note', () => {
    mount()
    expect(screen.getByText('A planning note: nothing marks the mob in game.')).toBeDefined()
  })

  it('names the markers in French for a French reader', () => {
    renderFr(<MarkerPalette marker={8} onMarker={() => {}} canClear={false} onClear={() => {}} />)
    expect(screen.getByRole('button', { name: 'Crâne' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Effacer les marqueurs' })).toBeDefined()
  })
})
