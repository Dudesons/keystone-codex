// ABOUTME: Tests the week's affix as the page holds it: Fortified first, then the one picked, remembered.
// ABOUTME: Mounts a probe twice, since the overview tab and another dungeon each mount a new page.

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWeeklyAffix } from './keyLevel'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Probe() {
  const [affix, setAffix] = useWeeklyAffix()
  return <button onClick={() => setAffix('tyrannical')}>{affix}</button>
}

describe('useWeeklyAffix', () => {
  it('starts on Fortified', () => {
    render(<Probe />)
    expect(screen.getByRole('button').textContent).toBe('fortified')
  })

  it('keeps the affix picked for the next page', () => {
    render(<Probe />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button').textContent).toBe('tyrannical')

    cleanup()
    render(<Probe />)
    expect(screen.getByRole('button').textContent).toBe('tyrannical')
  })

  it('starts on Fortified when what it kept is no affix', () => {
    localStorage.setItem('keystone-weekly-affix', 'bolstering')
    render(<Probe />)
    expect(screen.getByRole('button').textContent).toBe('fortified')
  })

  it('still takes a pick when the browser refuses to store anything', () => {
    const refuse = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    render(<Probe />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button').textContent).toBe('tyrannical')
  })
})
