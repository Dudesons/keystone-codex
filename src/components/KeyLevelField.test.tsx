// ABOUTME: Tests the key-level field: the level it shows, the levels it offers, the one it reports.
// ABOUTME: Controlled, so a recorded onChange is the whole of its effect.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderEn, renderFr } from '../test/render'
import KeyLevelField from './KeyLevelField'

afterEach(cleanup)

describe('KeyLevelField', () => {
  it('shows the level it is given', () => {
    renderEn(<KeyLevelField level={12} onChange={() => {}} />)
    expect((screen.getByLabelText('Key level') as HTMLSelectElement).value).toBe('12')
  })

  it('offers MDT’s levels, +1 to +35', () => {
    renderEn(<KeyLevelField level={10} onChange={() => {}} />)
    const options = [...(screen.getByLabelText('Key level') as HTMLSelectElement).options]
    expect(options).toHaveLength(35)
    expect(options[0].textContent).toBe('+1')
    expect(options[34].textContent).toBe('+35')
  })

  it('reports the level picked, as a number', () => {
    const picked: number[] = []
    renderEn(<KeyLevelField level={10} onChange={(n) => picked.push(n)} />)
    fireEvent.change(screen.getByLabelText('Key level'), { target: { value: '15' } })
    expect(picked).toEqual([15])
  })

  it('is labelled in French', () => {
    renderFr(<KeyLevelField level={10} onChange={() => {}} />)
    expect(screen.getByLabelText('Niveau de clé')).toBeDefined()
  })
})
