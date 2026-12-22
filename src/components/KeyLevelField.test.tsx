// ABOUTME: Tests the key-level field: the level and the week's affix it shows, offers and reports.
// ABOUTME: Controlled, so a recorded callback is the whole of its effect.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { WeeklyAffix } from '../lib/keyRules'
import { renderEn, renderFr } from '../test/render'
import KeyLevelField from './KeyLevelField'

afterEach(cleanup)

describe('KeyLevelField', () => {
  it('shows the level it is given', () => {
    renderEn(<KeyLevelField level={12} affix="fortified" onAffix={() => {}} onLevel={() => {}} />)
    expect((screen.getByLabelText('Key level') as HTMLSelectElement).value).toBe('12')
  })

  it('offers MDT’s levels, +1 to +35', () => {
    renderEn(<KeyLevelField level={10} affix="fortified" onAffix={() => {}} onLevel={() => {}} />)
    const options = [...(screen.getByLabelText('Key level') as HTMLSelectElement).options]
    expect(options).toHaveLength(35)
    expect(options[0].textContent).toBe('+1')
    expect(options[34].textContent).toBe('+35')
  })

  it('reports the level picked, as a number', () => {
    const picked: number[] = []
    renderEn(<KeyLevelField level={10} affix="fortified" onAffix={() => {}} onLevel={(n) => picked.push(n)} />)
    fireEvent.change(screen.getByLabelText('Key level'), { target: { value: '15' } })
    expect(picked).toEqual([15])
  })

  it('is labelled in French', () => {
    renderFr(<KeyLevelField level={10} affix="fortified" onAffix={() => {}} onLevel={() => {}} />)
    expect(screen.getByLabelText('Niveau de clé')).toBeDefined()
  })
})

describe('KeyLevelField — the week’s affix', () => {
  const field = (level: number, affix: WeeklyAffix = 'fortified', onAffix: (affix: WeeklyAffix) => void = () => {}) => (
    <KeyLevelField level={level} onLevel={() => {}} affix={affix} onAffix={onAffix} />
  )

  it.each([7, 8, 9])('offers Fortified and Tyrannical at +%i', (level) => {
    renderEn(field(level, 'tyrannical'))
    const select = screen.getByLabelText('Weekly affix') as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual(['Fortified', 'Tyrannical'])
    expect(select.value).toBe('tyrannical')
  })

  it.each([6, 10])('asks nothing at +%i, where the week changes nothing', (level) => {
    renderEn(field(level))
    expect(screen.queryByLabelText('Weekly affix')).toBeNull()
  })

  it('reports the affix picked', () => {
    const picked: WeeklyAffix[] = []
    renderEn(field(8, 'fortified', (affix) => picked.push(affix)))
    fireEvent.change(screen.getByLabelText('Weekly affix'), { target: { value: 'tyrannical' } })
    expect(picked).toEqual(['tyrannical'])
  })

  it('names them as the French client does', () => {
    renderFr(field(8))
    const select = screen.getByLabelText('Affixe de la semaine') as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual(['Fortifié', 'Tyrannique'])
  })
})
