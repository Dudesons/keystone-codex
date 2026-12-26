// ABOUTME: Tests the row of buttons a reader picks spell tags with: which tags it offers, in which order,
// ABOUTME: what a press does and keeps, and its labels in both languages.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SpellTag } from '../../lib/content'
import type { Chip } from '../../lib/tagFilter'
import { renderEn, renderFr } from '../../test/render'
import TagFilter from './TagFilter'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  localStorage.clear()
})

const chip = (tags: SpellTag[], over: Partial<Chip> = {}): Chip => ({ tags, interruptible: false, dispel: [], ...over })
/** A page with a dodge, a tank buster and a dispellable dodge. */
const PAGE = [chip(['dodge']), chip(['tank']), chip(['dodge'], { dispel: ['magic'] })]

const group = () => screen.getByRole('group', { name: 'Put forward' })
const buttons = () => within(group()).getAllByRole('button')
const button = (name: string) => within(group()).getByRole('button', { name })

describe('TagFilter', () => {
  it('offers a button per tag the page’s chips count as, in the order of the buttons', () => {
    renderEn(<TagFilter spells={PAGE} />)
    expect(buttons().map((b) => b.textContent)).toEqual(['DISPEL', 'TANK', 'DODGE'])
  })

  it('starts with no button pressed', () => {
    renderEn(<TagFilter spells={PAGE} />)
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false'])
  })

  it('presses a tag, keeps it for the next page, and takes it back on a second press', () => {
    renderEn(<TagFilter spells={PAGE} />)
    fireEvent.click(button('TANK'))
    expect(button('TANK').getAttribute('aria-pressed')).toBe('true')
    expect(button('DODGE').getAttribute('aria-pressed')).toBe('false')
    expect(localStorage.getItem('keystone-tags')).toBe('tank')

    fireEvent.click(button('TANK'))
    expect(button('TANK').getAttribute('aria-pressed')).toBe('false')
    expect(localStorage.getItem('keystone-tags')).toBe('')
  })

  it('shows as pressed what an earlier page picked', () => {
    localStorage.setItem('keystone-tags', 'dodge')
    renderEn(<TagFilter spells={PAGE} />)
    expect(button('DODGE').getAttribute('aria-pressed')).toBe('true')
  })

  it('offers a picked tag no chip of the page counts as, so it can be taken back', () => {
    localStorage.setItem('keystone-tags', 'soak')
    renderEn(<TagFilter spells={[chip(['tank'])]} />)
    expect(buttons().map((b) => b.textContent)).toEqual(['TANK', 'SOAK'])
    fireEvent.click(button('SOAK'))
    expect(buttons().map((b) => b.textContent)).toEqual(['TANK'])
  })

  it('offers no button for an ignored spell', () => {
    renderEn(<TagFilter spells={[chip(['ignore']), chip(['tank'])]} />)
    expect(buttons().map((b) => b.textContent)).toEqual(['TANK'])
  })

  it('draws nothing on a page with no chip and no pick', () => {
    const { container } = renderEn(<TagFilter spells={[]} />)
    expect(container.textContent).toBe('')
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('draws nothing on a page with no chip, whatever an earlier page picked', () => {
    localStorage.setItem('keystone-tags', 'tank')
    const { container } = renderEn(<TagFilter spells={[]} />)
    expect(container.textContent).toBe('')
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('names itself and its tags in French', () => {
    renderFr(<TagFilter spells={PAGE} />)
    const fr = screen.getByRole('group', { name: 'Mettre en avant' })
    expect(within(fr).getAllByRole('button').map((b) => b.textContent)).toEqual(['DISPEL', 'TANK', 'ESQUIVE'])
  })
})
