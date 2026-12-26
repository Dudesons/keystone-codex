// ABOUTME: Tests the reader's pick of tags as the app holds it: empty first, toggled, and remembered.
// ABOUTME: Mounts a probe twice, since each page of the site mounts anew and the pick has to reach the next.

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatPick } from './tagFilter'
import { TagPickProvider, useTagPick } from './tagPick'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Probe() {
  const { pick, toggle } = useTagPick()
  return (
    <>
      <output>{formatPick(pick) || 'none'}</output>
      <button onClick={() => toggle('tank')}>tank</button>
      <button onClick={() => toggle('dispel')}>dispel</button>
    </>
  )
}

const mount = () =>
  render(
    <TagPickProvider>
      <Probe />
    </TagPickProvider>,
  )
const shown = () => screen.getByRole('status').textContent
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('useTagPick', () => {
  it('starts with nothing picked', () => {
    mount()
    expect(shown()).toBe('none')
  })

  it('picks a tag, and takes it back on a second press', () => {
    mount()
    press('tank')
    expect(shown()).toBe('tank')
    press('tank')
    expect(shown()).toBe('none')
  })

  it('holds several tags at once', () => {
    mount()
    press('tank')
    press('dispel')
    expect(shown()).toBe('dispel,tank')
  })

  it('keeps the pick for the next page', () => {
    mount()
    press('dispel')
    expect(localStorage.getItem('keystone-tags')).toBe('dispel')

    cleanup()
    mount()
    expect(shown()).toBe('dispel')
  })

  it('forgets a pick taken back', () => {
    mount()
    press('dispel')
    press('dispel')

    cleanup()
    mount()
    expect(shown()).toBe('none')
  })

  it('starts from the tags it knows in what it kept', () => {
    localStorage.setItem('keystone-tags', 'healer,tank')
    mount()
    expect(shown()).toBe('tank')
  })

  it('still takes a pick when the browser refuses to store anything', () => {
    const refuse = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    mount()
    expect(shown()).toBe('none')
    press('tank')
    expect(write).toHaveBeenCalled()
    expect(shown()).toBe('tank')
  })

  it('reads no pick, and takes none, with no provider', () => {
    localStorage.setItem('keystone-tags', 'tank')
    render(<Probe />)
    expect(shown()).toBe('none')
    press('dispel')
    expect(shown()).toBe('none')
    expect(localStorage.getItem('keystone-tags')).toBe('tank')
  })
})
